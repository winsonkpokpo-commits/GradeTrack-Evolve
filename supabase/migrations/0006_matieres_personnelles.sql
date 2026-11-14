-- Matières personnelles : le catalogue global reste partagé en lecture seule.
alter table public.matiere
    add column if not exists eleve_id uuid references public.eleve (id) on delete cascade;

comment on column public.matiere.eleve_id is
    'Élève propriétaire d''une matière personnelle ; NULL pour le catalogue partagé.';

alter table public.matiere
    drop constraint if exists matiere_personnelle_nom_valide;
alter table public.matiere
    add constraint matiere_personnelle_nom_valide check (
        eleve_id is null
        or (
            char_length(btrim(nom)) between 1 and 80
            and (description is null or char_length(description) <= 500)
        )
    );

create unique index if not exists matiere_personnelle_nom_unique
    on public.matiere (eleve_id, lower(btrim(nom)))
    where eleve_id is not null;

drop policy if exists "matiere_select" on public.matiere;
drop policy if exists "matiere_personal_insert" on public.matiere;
drop policy if exists "matiere_personal_update" on public.matiere;
drop policy if exists "matiere_personal_delete" on public.matiere;
create policy "matiere_select" on public.matiere for select to public
    using (
        eleve_id is null
        or (
            auth.role() = 'authenticated'
            and public.can_write_own_student_data(eleve_id)
        )
    );

create policy "matiere_personal_insert" on public.matiere for insert to authenticated
    with check (eleve_id = public.current_eleve_id());
create policy "matiere_personal_update" on public.matiere for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
create policy "matiere_personal_delete" on public.matiere for delete to authenticated
    using (eleve_id = public.current_eleve_id());
