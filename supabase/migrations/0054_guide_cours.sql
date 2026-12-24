-- =============================================================================
-- 0054 — L'essentiel d'un cours, préparé par l'IA
--
-- Un guide par source du carnet : résumé, points clés, mots à connaître et questions à
-- poser. Il est enregistré : le rouvrir ne consomme pas d'IA. Il part avec sa source, donc
-- avec le carnet et avec le compte. Privé : seul l'élève le lit et l'écrit. Rejouable.
-- =============================================================================
begin;

create table if not exists public.carnet_guide (
    source_id uuid primary key,
    eleve_id uuid not null,
    resume text not null check (char_length(btrim(resume)) between 1 and 2000),
    points jsonb not null default '[]'::jsonb,
    termes jsonb not null default '[]'::jsonb,
    questions jsonb not null default '[]'::jsonb,
    -- Cours trop long pour être lu en entier : l'IA en a lu des passages répartis partout.
    partiel boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint carnet_guide_listes check (
        jsonb_typeof(points) = 'array' and jsonb_typeof(termes) = 'array' and jsonb_typeof(questions) = 'array'
    ),
    constraint carnet_guide_taille check (
        octet_length(points::text) + octet_length(termes::text) + octet_length(questions::text) <= 30000
    ),
    constraint carnet_guide_source_fkey foreign key (source_id, eleve_id)
        references public.carnet_source (id, eleve_id) on delete cascade
);
comment on table public.carnet_guide is
    'Resume, points cles, mots a connaitre et questions d''une source, prepares par l''IA.';

create index if not exists carnet_guide_eleve_idx on public.carnet_guide (eleve_id);

drop trigger if exists trg_carnet_guide_updated_at on public.carnet_guide;
create trigger trg_carnet_guide_updated_at before update on public.carnet_guide
    for each row execute function public.set_updated_at();

alter table public.carnet_guide enable row level security;
revoke all on table public.carnet_guide from public, anon, authenticated;
grant select, delete on table public.carnet_guide to authenticated;
grant insert (source_id, eleve_id, resume, points, termes, questions, partiel)
    on table public.carnet_guide to authenticated;
grant update (resume, points, termes, questions, partiel) on table public.carnet_guide to authenticated;

drop policy if exists carnet_guide_select on public.carnet_guide;
create policy carnet_guide_select on public.carnet_guide for select to authenticated
    using (eleve_id = public.current_eleve_id());
drop policy if exists carnet_guide_insert on public.carnet_guide;
create policy carnet_guide_insert on public.carnet_guide for insert to authenticated
    with check (eleve_id = public.current_eleve_id());
drop policy if exists carnet_guide_update on public.carnet_guide;
create policy carnet_guide_update on public.carnet_guide for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
drop policy if exists carnet_guide_delete on public.carnet_guide;
create policy carnet_guide_delete on public.carnet_guide for delete to authenticated
    using (eleve_id = public.current_eleve_id());

commit;
