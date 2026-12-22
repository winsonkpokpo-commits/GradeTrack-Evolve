-- 0032 : retire les politiques RLS de public.matiere absentes des migrations.
--
-- La base en ligne portait six politiques creees hors du depot, fondees sur
-- des colonnes user_id / etablissement_id que l'application n'utilise pas.
-- Les politiques permissives s'additionnent, donc :
--   * matiere_public_read rendait visibles a tous les matieres personnelles
--     des eleves (user_id et etablissement_id y sont nuls) ;
--   * matiere_owned_insert/update laissaient tout compte connecte ajouter ou
--     modifier une matiere sans eleve_id, donc publique pour tous.
-- Restent les politiques du depot : matiere_select, matiere_write et
-- matiere_personal_insert/update/delete. Aucune donnee n'est modifiee.
-- Rejouable sans erreur.
begin;

drop policy if exists matiere_public_read on public.matiere;
drop policy if exists matiere_establishment_read on public.matiere;
drop policy if exists matiere_owned_select on public.matiere;
drop policy if exists matiere_owned_insert on public.matiere;
drop policy if exists matiere_owned_update on public.matiere;
drop policy if exists matiere_owned_delete on public.matiere;

commit;
