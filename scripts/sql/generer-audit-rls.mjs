// Regenere supabase/diagnostics/audit_politiques_rls.sql a partir des
// migrations : rejoue tout sur une base vierge (PGlite) et fige la liste des
// politiques et des tables attendues.   npm run sql:audit
import fs from "node:fs";

import { baseAvecMigrations, fichierAudit, listerMigrations } from "./base.mjs";

const texte = (s) => `'${String(s).replace(/'/g, "''")}'`;

const base = await baseAvecMigrations();
const politiques = (
  await base.query(
    "select tablename, policyname, cmd from pg_policies where schemaname = 'public' order by 1, 2",
  )
).rows;
const tables = (
  await base.query(
    "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1",
  )
).rows;
await base.close();

const migrations = listerMigrations();
const plage = `${migrations[0].slice(0, 4)}-${migrations.at(-1).slice(0, 4)}`;
const sql = `-- Diagnostic en lecture seule : compare les politiques RLS de la base en ligne
-- a celles creees par les migrations ${plage}. Fichier genere par
-- « npm run sql:audit » (ne pas modifier a la main) ; la CI verifie qu'il est a jour.
-- Resultat attendu : aucune ligne. Chaque ligne est un ecart :
--   EN TROP        politique absente des migrations (souvent a retirer)
--   MANQUANTE      politique des migrations absente en ligne (migration non jouee ?)
--   COMMANDE       meme nom mais autre commande (SELECT, INSERT...)
--   RLS COUPEE     table des migrations dont la RLS est desactivee
--   TABLE EN TROP  table publique inconnue des migrations
with attendu (table_nom, politique, commande) as (values
${politiques.map((p) => `    (${texte(p.tablename)}, ${texte(p.policyname)}, ${texte(p.cmd)})`).join(",\n")}
),
tables_attendues (table_nom) as (values
${tables.map((t) => `    (${texte(t.relname)})`).join(",\n")}
),
en_ligne as (
    select tablename::text as table_nom, policyname::text as politique, cmd::text as commande
    from pg_policies where schemaname = 'public'
),
tables_en_ligne as (
    select c.relname::text as table_nom, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
)
select 'EN TROP' as ecart, l.table_nom, l.politique, l.commande as detail
from en_ligne l
where not exists (select 1 from attendu a where a.table_nom = l.table_nom and a.politique = l.politique)
union all
select 'MANQUANTE', a.table_nom, a.politique, a.commande
from attendu a
where not exists (select 1 from en_ligne l where l.table_nom = a.table_nom and l.politique = a.politique)
union all
select 'COMMANDE', a.table_nom, a.politique, 'attendu ' || a.commande || ', en ligne ' || l.commande
from attendu a join en_ligne l on l.table_nom = a.table_nom and l.politique = a.politique
where l.commande <> a.commande
union all
select 'RLS COUPEE', t.table_nom, null, null
from tables_en_ligne t
where not t.rls and exists (select 1 from tables_attendues a where a.table_nom = t.table_nom)
union all
select 'TABLE EN TROP', t.table_nom, null, case when t.rls then 'RLS active' else 'RLS DESACTIVEE' end
from tables_en_ligne t
where not exists (select 1 from tables_attendues a where a.table_nom = t.table_nom)
order by 1, 2, 3;
`;
fs.writeFileSync(fichierAudit, sql);
console.log(`${politiques.length} politiques et ${tables.length} tables ecrites dans ${fichierAudit}`);
