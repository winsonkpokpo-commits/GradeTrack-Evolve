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

import { baseAvecMigrations, dossierMigrations, fichierAudit, listerMigrations, racine } from "./base.mjs";
import { verifierDemo } from "./verifier-demo.mjs";

const dossierTests = path.join(racine, "supabase/tests");
const shim = fs.readFileSync(path.join(dossierTests, "support/pgtap_shim.sql"), "utf8");
// Migrations ecrites pour etre rejouables (create or replace, if not exists...).
const PREMIERE_MIGRATION_REJOUABLE = "0023";

function lignesTexte(resultats) {
  return resultats.flatMap((r) => r.rows.flatMap((ligne) => Object.values(ligne).map(String)));
}

async function main() {
  const filtre = process.argv[2] ?? "";
  const migrations = listerMigrations();
  const tests = fs
    .readdirSync(dossierTests)
    .filter((f) => f.endsWith(".sql") && f.includes(filtre))
    .sort();

  let base;
  try {
    base = await baseAvecMigrations();
  } catch (erreur) {
    console.error(`ECHEC ${erreur.message}`);
    process.exit(1);
  }
  console.log(`${migrations.length} migrations appliquees.`);

  let echecs = 0;

  // L'audit RLS doit decrire exactement les politiques des migrations.
  const ecarts = (await base.query(fs.readFileSync(fichierAudit, "utf8"))).rows;
  if (ecarts.length > 0) {
    echecs += 1;
    console.log("FAIL audit_politiques_rls.sql n'est plus a jour : lancez npm run sql:audit");
    ecarts.forEach((e) => console.log(`       ${Object.values(e).join(" | ")}`));
  } else {
    console.log("ok   audit_politiques_rls.sql a jour");
  }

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

  if ("ecole_demo".includes(filtre)) {
    const demo = await base.clone();
    try {
      await verifierDemo(demo);
      console.log("ok   supabase/demo : creation et suppression");
    } catch (erreur) {
      echecs += 1;
      console.log(`FAIL supabase/demo : ${erreur.message}`);
    } finally {
      await demo.close();
    }
  }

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
