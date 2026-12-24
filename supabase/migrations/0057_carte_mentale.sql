-- =============================================================================
-- 0057 — Carte mentale d'un cours, préparée par l'IA
--
-- Une carte par source du carnet : des branches, et sous chacune des notions avec leur
-- explication. Elle est enregistrée : la rouvrir ne consomme pas d'IA. Elle part avec sa
-- source, donc avec le carnet et avec le compte. Privée : seul l'élève la lit et l'écrit.
-- Rejouable.
-- =============================================================================
begin;

create table if not exists public.carnet_carte (
    source_id uuid primary key,
    eleve_id uuid not null,
    branches jsonb not null,
    -- Cours trop long pour être lu en entier : l'IA en a lu des passages répartis partout.
    partiel boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint carnet_carte_branches check (
        case when jsonb_typeof(branches) = 'array' then jsonb_array_length(branches) between 1 and 12 else false end
    ),
    constraint carnet_carte_taille check (octet_length(branches::text) <= 50000),
    constraint carnet_carte_source_fkey foreign key (source_id, eleve_id)
        references public.carnet_source (id, eleve_id) on delete cascade
);
comment on table public.carnet_carte is
    'Carte mentale d''une source : branches et notions expliquees, preparees par l''IA.';

create index if not exists carnet_carte_eleve_idx on public.carnet_carte (eleve_id);

drop trigger if exists trg_carnet_carte_updated_at on public.carnet_carte;
create trigger trg_carnet_carte_updated_at before update on public.carnet_carte
    for each row execute function public.set_updated_at();

alter table public.carnet_carte enable row level security;
revoke all on table public.carnet_carte from public, anon, authenticated;
grant select, delete on table public.carnet_carte to authenticated;
grant insert (source_id, eleve_id, branches, partiel) on table public.carnet_carte to authenticated;
grant update (branches, partiel) on table public.carnet_carte to authenticated;

drop policy if exists carnet_carte_select on public.carnet_carte;
create policy carnet_carte_select on public.carnet_carte for select to authenticated
    using (eleve_id = public.current_eleve_id());
drop policy if exists carnet_carte_insert on public.carnet_carte;
create policy carnet_carte_insert on public.carnet_carte for insert to authenticated
    with check (eleve_id = public.current_eleve_id());
drop policy if exists carnet_carte_update on public.carnet_carte;
create policy carnet_carte_update on public.carnet_carte for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
drop policy if exists carnet_carte_delete on public.carnet_carte;
create policy carnet_carte_delete on public.carnet_carte for delete to authenticated
    using (eleve_id = public.current_eleve_id());

commit;
