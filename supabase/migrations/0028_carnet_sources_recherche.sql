-- 0028 : Carnet N1 — carnets par matiere, sources de l'eleve et recherche.
--
--  A. carnet : un carnet par sujet ou matiere, prive a l'eleve.
--  B. carnet_source : texte colle, lien ou PDF (seul le texte extrait est
--     conserve, jamais le fichier). carnet_passage : la source decoupee en
--     passages numerotes, pour citer un endroit precis (et, plus tard, servir
--     de base aux reponses d'une IA).
--  C. Acces : uniquement l'eleve proprietaire (eleve_id = current_eleve_id()).
--     Ni l'ecole, ni les parents, ni l'admin systeme via l'API. Les cles
--     etrangeres composites (id, eleve_id) empechent de rattacher une source
--     au carnet d'un autre eleve.
--  D. ajouter_source_carnet : cree une source et ses passages en une seule
--     transaction, avec les limites. rechercher_carnet : recherche plein texte
--     en francais, insensible aux accents, avec l'extrait surligne.
--
-- Limites : 30 carnets par eleve, 50 sources par carnet, 300 000 caracteres
-- par source, 2 000 000 par eleve, 4 000 par passage.
-- Rejouable : if not exists, create or replace, drop ... if exists.
begin;

create extension if not exists unaccent with schema extensions;

do $$
begin
    if not exists (
        select 1 from pg_catalog.pg_ts_config c
        join pg_catalog.pg_namespace n on n.oid = c.cfgnamespace
        where n.nspname = 'public' and c.cfgname = 'francais'
    ) then
        create text search configuration public.francais (copy = pg_catalog.french);
        alter text search configuration public.francais
            alter mapping for hword, hword_part, word
            with extensions.unaccent, french_stem;
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- A. Carnets
-- ---------------------------------------------------------------------------
create table if not exists public.carnet (
    id uuid primary key default gen_random_uuid(),
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    titre text not null check (char_length(btrim(titre)) between 1 and 120),
    matiere_id uuid references public.matiere (id) on delete set null,
    description text check (description is null or char_length(description) <= 500),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint carnet_id_eleve_unique unique (id, eleve_id)
);
comment on table public.carnet is
    'Carnet d''etude prive d''un eleve (sources et recherche).';

create index if not exists carnet_eleve_idx on public.carnet (eleve_id, created_at desc);

-- ---------------------------------------------------------------------------
-- B. Sources et passages
-- ---------------------------------------------------------------------------
create table if not exists public.carnet_source (
    id uuid primary key default gen_random_uuid(),
    carnet_id uuid not null,
    eleve_id uuid not null,
    type text not null check (type in ('texte', 'lien', 'pdf')),
    titre text not null check (char_length(btrim(titre)) between 1 and 200),
    url text check (url is null or (url ~ '^https?://' and char_length(url) <= 2000)),
    nb_caracteres integer not null default 0 check (nb_caracteres between 0 and 300000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint carnet_source_lien_url check (type <> 'lien' or url is not null),
    constraint carnet_source_id_eleve_unique unique (id, eleve_id),
    constraint carnet_source_carnet_fkey foreign key (carnet_id, eleve_id)
        references public.carnet (id, eleve_id) on delete cascade
);
comment on table public.carnet_source is
    'Source ajoutee par l''eleve a un carnet ; seul le texte est conserve.';

create index if not exists carnet_source_carnet_idx
    on public.carnet_source (carnet_id, created_at);

create table if not exists public.carnet_passage (
    id uuid primary key default gen_random_uuid(),
    source_id uuid not null,
    eleve_id uuid not null,
    ordre integer not null check (ordre >= 1),
    texte text not null check (char_length(texte) between 1 and 4000),
    tsv tsvector generated always as (to_tsvector('public.francais', texte)) stored,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint carnet_passage_ordre_unique unique (source_id, ordre),
    constraint carnet_passage_source_fkey foreign key (source_id, eleve_id)
        references public.carnet_source (id, eleve_id) on delete cascade
);
comment on table public.carnet_passage is
    'Passage numerote d''une source de carnet, indexe pour la recherche.';

create index if not exists carnet_passage_tsv_idx on public.carnet_passage using gin (tsv);
create index if not exists carnet_passage_eleve_idx on public.carnet_passage (eleve_id);

drop trigger if exists trg_carnet_updated_at on public.carnet;
create trigger trg_carnet_updated_at
    before update on public.carnet
    for each row execute function public.set_updated_at();
drop trigger if exists trg_carnet_source_updated_at on public.carnet_source;
create trigger trg_carnet_source_updated_at
    before update on public.carnet_source
    for each row execute function public.set_updated_at();
drop trigger if exists trg_carnet_passage_updated_at on public.carnet_passage;
create trigger trg_carnet_passage_updated_at
    before update on public.carnet_passage
    for each row execute function public.set_updated_at();

-- Limite de carnets et matiere visible par l'eleve (referentiel ou la sienne).
create or replace function public.verifier_carnet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' and (
        select count(*) from public.carnet c where c.eleve_id = new.eleve_id
    ) >= 30 then
        raise exception 'Limite de 30 carnets atteinte.'
            using errcode = 'PT413', detail = 'carnet_limit_reached';
    end if;
    if new.matiere_id is not null and not exists (
        select 1 from public.matiere m
        where m.id = new.matiere_id
          and (m.eleve_id is null or m.eleve_id = new.eleve_id)
    ) then
        raise exception 'Matiere inconnue.'
            using errcode = 'PT422', detail = 'carnet_matiere_invalid';
    end if;
    return new;
end;
$$;
revoke all on function public.verifier_carnet() from public, anon, authenticated;

drop trigger if exists trg_carnet_verifier on public.carnet;
create trigger trg_carnet_verifier
    before insert or update of matiere_id on public.carnet
    for each row execute function public.verifier_carnet();

-- ---------------------------------------------------------------------------
-- C. Droits et RLS : l'eleve proprietaire uniquement
-- ---------------------------------------------------------------------------
alter table public.carnet enable row level security;
alter table public.carnet_source enable row level security;
alter table public.carnet_passage enable row level security;

revoke all on table public.carnet from public, anon, authenticated;
revoke all on table public.carnet_source from public, anon, authenticated;
revoke all on table public.carnet_passage from public, anon, authenticated;
grant select, insert, delete on table public.carnet to authenticated;
grant update (titre, matiere_id, description) on table public.carnet to authenticated;
grant select, delete on table public.carnet_source to authenticated;
grant update (titre) on table public.carnet_source to authenticated;
grant select on table public.carnet_passage to authenticated;

drop policy if exists "carnet_select" on public.carnet;
drop policy if exists "carnet_insert" on public.carnet;
drop policy if exists "carnet_update" on public.carnet;
drop policy if exists "carnet_delete" on public.carnet;
create policy "carnet_select" on public.carnet for select to authenticated
    using (eleve_id = public.current_eleve_id());
create policy "carnet_insert" on public.carnet for insert to authenticated
    with check (eleve_id = public.current_eleve_id());
create policy "carnet_update" on public.carnet for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
create policy "carnet_delete" on public.carnet for delete to authenticated
    using (eleve_id = public.current_eleve_id());

drop policy if exists "carnet_source_select" on public.carnet_source;
drop policy if exists "carnet_source_update" on public.carnet_source;
drop policy if exists "carnet_source_delete" on public.carnet_source;
create policy "carnet_source_select" on public.carnet_source for select to authenticated
    using (eleve_id = public.current_eleve_id());
create policy "carnet_source_update" on public.carnet_source for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
create policy "carnet_source_delete" on public.carnet_source for delete to authenticated
    using (eleve_id = public.current_eleve_id());

drop policy if exists "carnet_passage_select" on public.carnet_passage;
create policy "carnet_passage_select" on public.carnet_passage for select to authenticated
    using (eleve_id = public.current_eleve_id());

-- ---------------------------------------------------------------------------
-- D. Ajout d'une source et recherche
-- ---------------------------------------------------------------------------
create or replace function public.ajouter_source_carnet(
    p_carnet_id uuid,
    p_type text,
    p_titre text,
    p_url text,
    p_passages text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid := public.current_eleve_id();
    v_source_id uuid;
    v_passages text[];
    v_nb_caracteres integer;
begin
    if v_eleve_id is null then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403';
    end if;
    if not exists (
        select 1 from public.carnet c
        where c.id = p_carnet_id and c.eleve_id = v_eleve_id
    ) then
        raise exception 'Carnet introuvable.' using errcode = 'PT404';
    end if;
    if p_type is null or p_type not in ('texte', 'lien', 'pdf') then
        raise exception 'Type de source invalide.'
            using errcode = 'PT422', detail = 'source_type_invalid';
    end if;

    -- Passages vides retires ; l'ordre d'origine est conserve.
    select coalesce(array_agg(btrim(p) order by o), '{}')
      into v_passages
      from unnest(coalesce(p_passages, '{}')) with ordinality as t(p, o)
     where btrim(p) <> '';

    if p_type <> 'lien' and cardinality(v_passages) = 0 then
        raise exception 'La source ne contient aucun texte.'
            using errcode = 'PT422', detail = 'source_empty';
    end if;
    if cardinality(v_passages) > 2000 or exists (
        select 1 from unnest(v_passages) p where char_length(p) > 4000
    ) then
        raise exception 'Passages trop nombreux ou trop longs.'
            using errcode = 'PT422', detail = 'source_passages_invalid';
    end if;

    select coalesce(sum(char_length(p)), 0) into v_nb_caracteres from unnest(v_passages) p;
    if v_nb_caracteres > 300000 then
        raise exception 'Source trop volumineuse (300 000 caracteres au plus).'
            using errcode = 'PT413', detail = 'source_too_large';
    end if;
    if (select count(*) from public.carnet_source s where s.carnet_id = p_carnet_id) >= 50 then
        raise exception 'Limite de 50 sources par carnet atteinte.'
            using errcode = 'PT413', detail = 'source_limit_reached';
    end if;
    if (
        select coalesce(sum(s.nb_caracteres), 0) from public.carnet_source s
        where s.eleve_id = v_eleve_id
    ) + v_nb_caracteres > 2000000 then
        raise exception 'Espace des carnets plein (2 000 000 caracteres).'
            using errcode = 'PT413', detail = 'storage_limit_reached';
    end if;

    insert into public.carnet_source (carnet_id, eleve_id, type, titre, url, nb_caracteres)
    values (p_carnet_id, v_eleve_id, p_type, btrim(p_titre), nullif(btrim(p_url), ''), v_nb_caracteres)
    returning id into v_source_id;

    insert into public.carnet_passage (source_id, eleve_id, ordre, texte)
    select v_source_id, v_eleve_id, o::integer, p
    from unnest(v_passages) with ordinality as t(p, o);

    return v_source_id;
end;
$$;

revoke all on function public.ajouter_source_carnet(uuid, text, text, text, text[])
    from public, anon;
grant execute on function public.ajouter_source_carnet(uuid, text, text, text, text[])
    to authenticated;

-- Recherche sous les droits de l'appelant : la RLS limite aux passages de
-- l'eleve. Les termes trouves sont encadres par ⟦ et ⟧ (texte brut, jamais
-- de HTML), que l'interface met en valeur.
create or replace function public.rechercher_carnet(
    p_carnet_id uuid,
    p_requete text,
    p_limite integer default 20
)
returns table (
    source_id uuid,
    source_titre text,
    source_type text,
    passage_id uuid,
    ordre integer,
    extrait text,
    rang real
)
language sql
stable
security invoker
set search_path = ''
as $$
    with requete as (
        select websearch_to_tsquery('public.francais', left(coalesce(p_requete, ''), 200)) as q
    ),
    meilleurs as (
        select p.id, p.source_id, p.ordre, p.texte, ts_rank(p.tsv, r.q) as rang, r.q
        from public.carnet_passage p
        join public.carnet_source s on s.id = p.source_id
        cross join requete r
        where s.carnet_id = p_carnet_id
          and p.tsv @@ r.q
        order by rang desc, p.source_id, p.ordre
        limit least(greatest(coalesce(p_limite, 20), 1), 50)
    )
    select m.source_id, s.titre, s.type, m.id, m.ordre,
           ts_headline('public.francais', m.texte, m.q,
               'StartSel=⟦, StopSel=⟧, MaxWords=40, MinWords=15, MaxFragments=2, FragmentDelimiter=" … "'),
           m.rang
    from meilleurs m
    join public.carnet_source s on s.id = m.source_id
    order by m.rang desc, m.source_id, m.ordre;
$$;

revoke all on function public.rechercher_carnet(uuid, text, integer) from public, anon;
grant execute on function public.rechercher_carnet(uuid, text, integer) to authenticated;

commit;
