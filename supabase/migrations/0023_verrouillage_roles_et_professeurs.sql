-- Ferme deux escalades de privileges :
--   1. un utilisateur pouvait modifier sa propre colonne utilisateur.role
--      (ou supprimer/recreer son profil) et devenir admin_systeme ;
--   2. un professeur pouvait reattribuer la fiche d'un collegue a un autre
--      compte, et donc lui ouvrir ses classes.
-- Les RPC SECURITY DEFINER (onboarding admin, affectation professeur,
-- conversion parent) et le trigger d'inscription ne sont pas affectes.
-- Ce script peut etre rejoue sans effet supplementaire.
begin;

-- 1. utilisateur : lecture inchangee ; seuls nom, prenom et photo restent
--    modifiables par le titulaire. role et email passent par le serveur.
drop policy if exists "utilisateur_insert" on public.utilisateur;
drop policy if exists "utilisateur_delete" on public.utilisateur;
drop policy if exists "utilisateur_update" on public.utilisateur;
create policy "utilisateur_update" on public.utilisateur
    for update to authenticated
    using (id = auth.uid())
    with check (id = auth.uid());

revoke all on table public.utilisateur from public, anon, authenticated;
grant select on table public.utilisateur to authenticated;
grant update (nom, prenom, photo_url) on table public.utilisateur to authenticated;

-- 2. eleve : le rattachement (utilisateur_id, classe_id) n'est plus modifiable
--    directement ; l'eleve garde ses informations descriptives.
drop policy if exists "eleve_insert" on public.eleve;
drop policy if exists "eleve_delete" on public.eleve;

revoke all on table public.eleve from public, anon, authenticated;
grant select on table public.eleve to authenticated;
grant update (date_naissance, niveau, annee_entree) on table public.eleve to authenticated;

-- 3. professeur : creation et modification par la RPC assigner_professeur_classe
--    uniquement ; retrait reserve a l'administration de l'etablissement.
drop policy if exists "professeur_insert" on public.professeur;
drop policy if exists "professeur_update" on public.professeur;
drop policy if exists "professeur_delete" on public.professeur;
create policy "professeur_delete" on public.professeur
    for delete to authenticated
    using (public.is_establishment_admin(etablissement_id));

revoke all on table public.professeur from public, anon, authenticated;
grant select, delete on table public.professeur to authenticated;

commit;
