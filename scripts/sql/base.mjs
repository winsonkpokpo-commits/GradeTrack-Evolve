// Base Postgres en memoire (PGlite) imitant Supabase, avec toutes les
// migrations appliquees. Partage par les tests SQL et le generateur d'audit.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

export const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const dossierMigrations = path.join(racine, "supabase/migrations");
export const fichierAudit = path.join(racine, "supabase/diagnostics/audit_politiques_rls.sql");

// Socle minimal imitant Supabase : schema auth, roles, privileges par defaut.
export const SOCLE_SUPABASE = `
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

export function listerMigrations() {
  return fs.readdirSync(dossierMigrations).filter((f) => f.endsWith(".sql")).sort();
}

/** Base neuve avec le socle et toutes les migrations ; leve l'erreur de la migration fautive. */
export async function baseAvecMigrations() {
  const base = new PGlite({ extensions: { pgcrypto, unaccent } });
  await base.exec(SOCLE_SUPABASE);
  for (const fichier of listerMigrations()) {
    try {
      await base.exec(fs.readFileSync(path.join(dossierMigrations, fichier), "utf8"));
    } catch (erreur) {
      throw new Error(`migration ${fichier} : ${erreur.message}`);
    }
  }
  return base;
}
