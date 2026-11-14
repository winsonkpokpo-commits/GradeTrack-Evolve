-- Disponibilites personnelles et seances de travail de l'eleve.
begin;

create table public.disponibilite_eleve (
    id uuid primary key default gen_random_uuid(),
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    type_recurrence text not null check (
        type_recurrence in ('hebdomadaire', 'ponctuelle')
    ),
    jour_semaine smallint check (jour_semaine between 1 and 7),
    date_disponible date,
    heure_debut time not null,
    heure_fin time not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (heure_debut < heure_fin),
    check (
        (type_recurrence = 'hebdomadaire'
            and jour_semaine is not null
            and date_disponible is null)
        or
        (type_recurrence = 'ponctuelle'
            and jour_semaine is null
            and date_disponible is not null)
    )
);
comment on table public.disponibilite_eleve is
    'Creneaux personnels de disponibilite, recurrents ou dates, en heure locale.';

create table public.seance_etude (
    id uuid primary key default gen_random_uuid(),
    plan_etude_id uuid not null references public.plan_etude (id) on delete cascade,
    titre text not null check (length(trim(titre)) between 1 and 120),
    objectif text,
    date_session date not null,
    heure_debut time not null,
    heure_fin time not null,
    statut text not null default 'prevue' check (
        statut in ('prevue', 'terminee', 'annulee')
    ),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (heure_debut < heure_fin)
);
comment on table public.seance_etude is
    'Seances manuelles rattachees a un plan personnel et a un creneau disponible.';

create index disponibilite_eleve_owner_idx
    on public.disponibilite_eleve (eleve_id, type_recurrence, jour_semaine, date_disponible);
create index seance_etude_plan_date_idx
    on public.seance_etude (plan_etude_id, date_session, heure_debut);

create trigger trg_disponibilite_eleve_updated_at
    before update on public.disponibilite_eleve
    for each row execute function public.set_updated_at();
create trigger trg_seance_etude_updated_at
    before update on public.seance_etude
    for each row execute function public.set_updated_at();

alter table public.disponibilite_eleve enable row level security;
alter table public.seance_etude enable row level security;

revoke all on table public.disponibilite_eleve, public.seance_etude
    from public, anon, authenticated;
grant select, insert, update, delete
    on table public.disponibilite_eleve, public.seance_etude to authenticated;

drop policy if exists "plan_etude_select" on public.plan_etude;
create policy "plan_etude_select" on public.plan_etude for select to authenticated
    using (public.can_write_own_student_data(eleve_id));

create policy "disponibilite_eleve_select" on public.disponibilite_eleve
    for select to authenticated
    using (public.can_write_own_student_data(eleve_id));
create policy "disponibilite_eleve_insert" on public.disponibilite_eleve
    for insert to authenticated
    with check (public.can_write_own_student_data(eleve_id));
create policy "disponibilite_eleve_update" on public.disponibilite_eleve
    for update to authenticated
    using (public.can_write_own_student_data(eleve_id))
    with check (public.can_write_own_student_data(eleve_id));
create policy "disponibilite_eleve_delete" on public.disponibilite_eleve
    for delete to authenticated
    using (public.can_write_own_student_data(eleve_id));

create policy "seance_etude_select" on public.seance_etude for select to authenticated
    using (
        exists (
            select 1 from public.plan_etude p
            where p.id = seance_etude.plan_etude_id
              and public.can_write_own_student_data(p.eleve_id)
        )
    );
create policy "seance_etude_insert" on public.seance_etude for insert to authenticated
    with check (
        exists (
            select 1 from public.plan_etude p
            where p.id = seance_etude.plan_etude_id
              and public.can_write_own_student_data(p.eleve_id)
        )
    );
create policy "seance_etude_update" on public.seance_etude for update to authenticated
    using (
        exists (
            select 1 from public.plan_etude p
            where p.id = seance_etude.plan_etude_id
              and public.can_write_own_student_data(p.eleve_id)
        )
    )
    with check (
        exists (
            select 1 from public.plan_etude p
            where p.id = seance_etude.plan_etude_id
              and public.can_write_own_student_data(p.eleve_id)
        )
    );
create policy "seance_etude_delete" on public.seance_etude for delete to authenticated
    using (
        exists (
            select 1 from public.plan_etude p
            where p.id = seance_etude.plan_etude_id
              and public.can_write_own_student_data(p.eleve_id)
        )
    );

-- Preserve the scheduling invariant even when a client writes through PostgREST.
create or replace function public.valider_seance_etude()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid;
    v_date_debut date;
    v_date_fin date;
    v_plan_statut text;
    v_champs_modifies boolean;
begin
    select p.eleve_id, p.date_debut, p.date_fin, p.statut
      into v_eleve_id, v_date_debut, v_date_fin, v_plan_statut
      from public.plan_etude p
     where p.id = new.plan_etude_id;

    if not found then
        raise exception 'Plan d''etude introuvable.' using errcode = '23503';
    end if;

    if tg_op = 'INSERT' then
        v_champs_modifies := true;
    else
        v_champs_modifies := new.plan_etude_id is distinct from old.plan_etude_id
            or new.date_session is distinct from old.date_session
            or new.heure_debut is distinct from old.heure_debut
            or new.heure_fin is distinct from old.heure_fin
            or (
                new.statut = 'prevue'
                and old.statut is distinct from new.statut
            );
    end if;

    if v_champs_modifies then
        if v_plan_statut <> 'actif'
           or new.date_session < v_date_debut
           or (v_date_fin is not null and new.date_session > v_date_fin) then
            raise exception 'La seance doit etre comprise dans les dates d''un plan actif.'
                using errcode = '23514';
        end if;

        if not exists (
            select 1
              from public.disponibilite_eleve d
             where d.eleve_id = v_eleve_id
               and d.heure_debut <= new.heure_debut
               and d.heure_fin >= new.heure_fin
               and (
                   (d.type_recurrence = 'ponctuelle'
                       and d.date_disponible = new.date_session)
                   or
                   (d.type_recurrence = 'hebdomadaire'
                       and d.jour_semaine = extract(isodow from new.date_session)::smallint)
               )
        ) then
            raise exception 'La seance doit tenir dans un creneau de disponibilite.'
                using errcode = '23514';
        end if;
    end if;

    perform pg_advisory_xact_lock(hashtext(v_eleve_id::text));

    if new.statut <> 'annulee' and exists (
        select 1
          from public.seance_etude s
          join public.plan_etude p on p.id = s.plan_etude_id
         where p.eleve_id = v_eleve_id
           and s.date_session = new.date_session
           and s.id <> new.id
           and s.statut <> 'annulee'
           and s.heure_debut < new.heure_fin
           and s.heure_fin > new.heure_debut
    ) then
        raise exception 'Une autre seance est deja prevue sur ce creneau.'
            using errcode = '23P01';
    end if;

    return new;
end;
$$;

create trigger trg_valider_seance_etude
    before insert or update on public.seance_etude
    for each row execute function public.valider_seance_etude();
revoke all on function public.valider_seance_etude()
    from public, anon, authenticated;

commit;
