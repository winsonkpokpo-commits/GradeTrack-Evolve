-- Autorise les périodes privées d'un élève sans modifier les périodes de classe.
alter table public.trimestre
    alter column classe_id drop not null;

alter table public.trimestre
    add column eleve_id uuid references public.eleve (id) on delete cascade;

alter table public.trimestre
    add constraint trimestre_un_proprietaire check (
        (classe_id is not null and eleve_id is null)
        or (classe_id is null and eleve_id is not null)
    );

create unique index trimestre_eleve_nom_unique
    on public.trimestre (eleve_id, lower(btrim(nom)))
    where eleve_id is not null;

drop policy if exists "trimestre_select" on public.trimestre;
create policy "trimestre_select" on public.trimestre for select to authenticated
    using (
        (
            classe_id is not null
            and exists (
                select 1
                from public.classe c
                where c.id = trimestre.classe_id
                  and public.can_read_establishment(c.etablissement_id)
            )
        )
        or trimestre.eleve_id = public.current_eleve_id()
    );

drop policy if exists "trimestre_insert" on public.trimestre;
create policy "trimestre_insert" on public.trimestre for insert to authenticated
    with check (
        (
            classe_id is not null
            and exists (
                select 1
                from public.classe c
                where c.id = trimestre.classe_id
                  and public.can_manage_establishment(c.etablissement_id)
            )
        )
        or trimestre.eleve_id = public.current_eleve_id()
    );
