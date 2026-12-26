-- =============================================================================
-- 0067 — Leçon pas à pas d'un cours, préparée par l'IA
--
-- Une leçon par source du carnet : de petites étapes (idée, exemple, question corrigée tout de
-- suite). Elle est enregistrée : la refaire ne consomme pas d'IA. Elle part avec sa source,
-- donc avec le carnet et avec le compte. Privée : seul l'élève la lit et l'écrit. Rejouable.
-- =============================================================================

create table if not exists public.carnet_lecon (
    source_id uuid primary key,
    eleve_id uuid not null,
    niveau text not null,
    etapes jsonb not null,
    -- Cours trop long pour être lu en entier : l'IA en a lu des passages répartis partout.
    partiel boolean not null default false,
    -- Étapes réussies du premier coup, au dernier passage. Null : pas encore faite.
    bonnes smallint,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint carnet_lecon_niveau check (niveau in ('bases', 'consolider', 'approfondir')),
    constraint carnet_lecon_etapes check (
        case when jsonb_typeof(etapes) = 'array' then jsonb_array_length(etapes) between 1 and 10 else false end
    ),
    constraint carnet_lecon_bonnes check (
        bonnes is null or case when jsonb_typeof(etapes) = 'array'
                               then bonnes between 0 and jsonb_array_length(etapes) else false end
    ),
    constraint carnet_lecon_taille check (octet_length(etapes::text) <= 60000),
    constraint carnet_lecon_source_fkey foreign key (source_id, eleve_id)
        references public.carnet_source (id, eleve_id) on delete cascade
);
comment on table public.carnet_lecon is
    'Lecon pas a pas d''une source : idee, exemple et question a chaque etape, preparee par l''IA.';

create index if not exists carnet_lecon_eleve_idx on public.carnet_lecon (eleve_id);

drop trigger if exists trg_carnet_lecon_updated_at on public.carnet_lecon;
create trigger trg_carnet_lecon_updated_at before update on public.carnet_lecon
    for each row execute function public.set_updated_at();

alter table public.carnet_lecon enable row level security;
revoke all on table public.carnet_lecon from public, anon, authenticated;
grant select, delete on table public.carnet_lecon to authenticated;
grant insert (source_id, eleve_id, niveau, etapes, partiel, bonnes) on table public.carnet_lecon to authenticated;
grant update (niveau, etapes, partiel, bonnes) on table public.carnet_lecon to authenticated;

drop policy if exists carnet_lecon_select on public.carnet_lecon;
create policy carnet_lecon_select on public.carnet_lecon for select to authenticated
    using (eleve_id = public.current_eleve_id());
drop policy if exists carnet_lecon_insert on public.carnet_lecon;
create policy carnet_lecon_insert on public.carnet_lecon for insert to authenticated
    with check (eleve_id = public.current_eleve_id());
drop policy if exists carnet_lecon_update on public.carnet_lecon;
create policy carnet_lecon_update on public.carnet_lecon for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
drop policy if exists carnet_lecon_delete on public.carnet_lecon;
create policy carnet_lecon_delete on public.carnet_lecon for delete to authenticated
    using (eleve_id = public.current_eleve_id());

notify pgrst, 'reload schema';
