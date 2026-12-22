-- 0033 : retire sept politiques RLS signalees par l'audit
-- (supabase/diagnostics/audit_politiques_rls.sql) sur la base en ligne.
--
--   * parent_insert, parent_update, parent_delete : politiques de 0001/0003
--     que 0020 devait supprimer. Les liens Parent ne doivent changer que par
--     les fonctions qui appliquent le consentement de l'eleve et conservent
--     l'historique des revocations.
--   * classe_owned_select/insert/update/delete : absentes des migrations ;
--     la creation et la modification des classes restent reservees aux
--     admins d'etablissement (classe_insert/update/delete, 0017).
--
-- Aucune donnee n'est modifiee. Rejouable sans erreur.
begin;

drop policy if exists "parent_insert" on public.parent;
drop policy if exists "parent_update" on public.parent;
drop policy if exists "parent_delete" on public.parent;

drop policy if exists classe_owned_select on public.classe;
drop policy if exists classe_owned_insert on public.classe;
drop policy if exists classe_owned_update on public.classe;
drop policy if exists classe_owned_delete on public.classe;

commit;
