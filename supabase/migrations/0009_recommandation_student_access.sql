-- Les recommandations sont privees a l'eleve concerne et a l'admin systeme.
-- L'eleve authentifie peut creer uniquement des lignes qui lui appartiennent.
begin;

revoke all on table public.recommandation_ia from public, anon, authenticated;
grant select, insert, update, delete
    on table public.recommandation_ia to authenticated;

drop policy if exists "recommandation_select" on public.recommandation_ia;
create policy "recommandation_select" on public.recommandation_ia for select to authenticated
    using (
        eleve_id = public.current_eleve_id()
        or public.is_admin_systeme()
    );

drop policy if exists "recommandation_insert" on public.recommandation_ia;
create policy "recommandation_insert" on public.recommandation_ia for insert to authenticated
    with check (eleve_id = public.current_eleve_id());

comment on policy "recommandation_select" on public.recommandation_ia is
    'Lecture reservee a l''eleve concerne et a l''admin systeme.';
comment on policy "recommandation_insert" on public.recommandation_ia is
    'Un eleve authentifie ne peut inserer que ses propres recommandations.';

commit;
