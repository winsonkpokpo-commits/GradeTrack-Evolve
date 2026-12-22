// Rejoue toutes les migrations sur une base Postgres en memoire (PGlite), puis
// execute chaque fichier supabase/tests/*.sql sur une copie neuve de cette base.
// Aucune connexion a Supabase : donnees fictives uniquement.
//
//   npm run test:sql                      # tous les tests
//   npm run test:sql -- reparations_flux  # fichiers dont le nom contient ce filtre
//
// Un test pgTAP echoue si une ligne « not ok » ou un bilan « # Looks like ... »
// est produit ; un test en DO-block echoue s'il leve une erreur.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dossierMigrations = path.join(racine, "supabase/migrations");
const dossierTests = path.join(racine, "supabase/tests");
const shim = fs.readFileSync(path.join(dossierTests, "support/pgtap_shim.sql"), "utf8");
// Migrations ecrites pour etre rejouables (create or replace, if not exists...).
const PREMIERE_MIGRATION_REJOUABLE = "0023";

// Socle minimal imitant Supabase : schema auth, roles, privileges par defaut.
const SOCLE_SUPABASE = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema extensions;
create table auth.users (
    id uuid primary key default gen_random_uuid(),
    instance_id uuid, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, confirmed_at timestamptz,
    raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}',
    created_at timestamptz default now(), updated_at timestamptz default now(),
    is_anonymous boolean default false
);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), auth.jwt() ->> 'sub')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.jwt() ->> 'role') $$;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create publication supabase_realtime;
`;

function lignesTexte(resultats) {
  return resultats.flatMap((r) => r.rows.flatMap((ligne) => Object.values(ligne).map(String)));
}

async function main() {
  const filtre = process.argv[2] ?? "";
  const migrations = fs.readdirSync(dossierMigrations).filter((f) => f.endsWith(".sql")).sort();
  const tests = fs
    .readdirSync(dossierTests)
    .filter((f) => f.endsWith(".sql") && f.includes(filtre))
    .sort();

  const base = new PGlite({ extensions: { pgcrypto, unaccent } });
  await base.exec(SOCLE_SUPABASE);
  for (const fichier of migrations) {
    try {
      await base.exec(fs.readFileSync(path.join(dossierMigrations, fichier), "utf8"));
    } catch (erreur) {
      console.error(`ECHEC migration ${fichier} : ${erreur.message}`);
      process.exit(1);
    }
  }
  console.log(`${migrations.length} migrations appliquees.`);

  let echecs = 0;

  const rejeu = await base.clone();
  for (const fichier of migrations.filter((f) => f >= PREMIERE_MIGRATION_REJOUABLE)) {
    try {
      await rejeu.exec(fs.readFileSync(path.join(dossierMigrations, fichier), "utf8"));
      console.log(`ok   rejeu ${fichier}`);
    } catch (erreur) {
      echecs += 1;
      console.log(`FAIL rejeu ${fichier} : ${erreur.message}`);
    }
  }
  await rejeu.close();

  await base.exec(shim);
  for (const fichier of tests) {
    const db = await base.clone();
    try {
      const contenu = fs.readFileSync(path.join(dossierTests, fichier), "utf8");
      // Un fichier vidé par erreur ne doit pas passer pour un test réussi.
      if (!contenu.replace(/--.*$/gm, "").trim()) throw new Error("fichier de test vide");
      const sortie = lignesTexte(await db.exec(contenu));
      const problemes = sortie.filter((l) => l.startsWith("not ok") || l.startsWith("# Looks like"));
      const reussis = sortie.filter((l) => l.startsWith("ok ")).length;
      if (problemes.length > 0) {
        echecs += 1;
        console.log(`FAIL ${fichier}`);
        problemes.forEach((l) => console.log(`       ${l}`));
      } else {
        console.log(`ok   ${fichier}${reussis ? ` (${reussis} assertions)` : ""}`);
      }
    } catch (erreur) {
      echecs += 1;
      console.log(`FAIL ${fichier} : ${erreur.message}`);
    } finally {
      await db.close();
    }
  }

  await base.close();
  if (echecs > 0) {
    console.log(`\n${echecs} echec(s).`);
    process.exit(1);
  }
  console.log("\nTous les tests SQL passent.");
}

await main();
