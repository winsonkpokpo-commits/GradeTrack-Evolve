-- 0029 : Carnet N3 — fiches de revision espacee et quiz, crees par l'eleve.
--
--  A. fiche : recto / verso, rattachee a un carnet et, au besoin, a un passage
--     de source (citation). Revision espacee a cinq boites : « su » fait
--     monter d'une boite (revue dans 1, 2, 4, 8 puis 16 jours), « rate »
--     renvoie en boite 1, a revoir le jour meme. Le jour est celui du Benin.
--     revision_fiche garde l'historique, base du suivi de maitrise (N4).
--  B. question_quiz : QCM, vrai/faux ou reponse courte. tentative_quiz garde
--     le score de chaque passage du quiz (corrige par l'API).
--  C. Acces : l'eleve proprietaire uniquement, comme les carnets (0028). La
--     progression des fiches ne change que par reviser_fiche.
--
-- Limites : 500 fiches et 300 questions par carnet, 3 000 fiches par eleve.
-- Rejouable : if not exists, create or replace, drop ... if exists.
begin;

create or replace function public.date_benin()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Africa/Porto-Novo')::date $$;

-- Un passage cite par une fiche ou une question doit appartenir au meme eleve.
do $$
begin
    if not exists (
        select 1 from pg_catalog.pg_constraint
        where conname = 'carnet_passage_id_eleve_unique'
    ) then
        alter table public.carnet_passage
            add constraint carnet_passage_id_eleve_unique unique (id, eleve_id);
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- A. Fiches et revisions
-- ---------------------------------------------------------------------------
create table if not exists public.fiche (
    id uuid primary key default gen_random_uuid(),
    carnet_id uuid not null,
    eleve_id uuid not null,
    recto text not null check (char_length(btrim(recto)) between 1 and 1000),
    verso text not null check (char_length(btrim(verso)) between 1 and 2000),
    passage_id uuid,
    boite smallint not null default 1 check (boite between 1 and 5),
    prochaine_revision date not null default public.date_benin(),
    nb_revisions integer not null default 0 check (nb_revisions >= 0),
    nb_reussites integer not null default 0 check (nb_reussites between 0 and nb_revisions),
    derniere_revision timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint fiche_id_eleve_unique unique (id, eleve_id),
    constraint fiche_carnet_fkey foreign key (carnet_id, eleve_id)
        references public.carnet (id, eleve_id) on delete cascade,
    constraint fiche_passage_fkey foreign key (passage_id, eleve_id)
        references public.carnet_passage (id, eleve_id) on delete set null (passage_id)
);
comment on table public.fiche is
    'Fiche recto/verso d''un carnet, en revision espacee (boites 1 a 5).';

create index if not exists fiche_carnet_idx on public.fiche (carnet_id, created_at);
create index if not exists fiche_a_reviser_idx on public.fiche (eleve_id, prochaine_revision, boite);

create table if not exists public.revision_fiche (
    id uuid primary key default gen_random_uuid(),
    fiche_id uuid not null,
    eleve_id uuid not null,
    resultat text not null check (resultat in ('su', 'rate')),
    boite_avant smallint not null check (boite_avant between 1 and 5),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint revision_fiche_fkey foreign key (fiche_id, eleve_id)
        references public.fiche (id, eleve_id) on delete cascade
);
comment on table public.revision_fiche is
    'Historique des revisions de fiches (« su » ou « rate »).';

create index if not exists revision_fiche_eleve_idx on public.revision_fiche (eleve_id, created_at desc);
create index if not exists revision_fiche_fiche_idx on public.revision_fiche (fiche_id);

-- ---------------------------------------------------------------------------
-- B. Questions et tentatives de quiz
-- ---------------------------------------------------------------------------
create table if not exists public.question_quiz (
    id uuid primary key default gen_random_uuid(),
    carnet_id uuid not null,
    eleve_id uuid not null,
    type text not null check (type in ('qcm', 'vrai_faux', 'reponse_courte')),
    enonce text not null check (char_length(btrim(enonce)) between 1 and 1000),
    choix text[] not null default '{}',
    reponses_acceptees text[] not null,
    explication text check (explication is null or char_length(explication) <= 2000),
    passage_id uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint question_quiz_taille check (
        char_length(array_to_string(choix, '')) <= 3000
        and char_length(array_to_string(reponses_acceptees, '')) <= 1000
    ),
    constraint question_quiz_forme check (
        (type = 'qcm'
            and cardinality(choix) between 2 and 6
            and cardinality(reponses_acceptees) = 1
            and reponses_acceptees[1] = any (choix))
        or (type = 'vrai_faux'
            and cardinality(choix) = 0
            and reponses_acceptees in ('{vrai}', '{faux}'))
        or (type = 'reponse_courte'
            and cardinality(choix) = 0
            and cardinality(reponses_acceptees) between 1 and 10)
    ),
    constraint question_quiz_carnet_fkey foreign key (carnet_id, eleve_id)
        references public.carnet (id, eleve_id) on delete cascade,
    constraint question_quiz_passage_fkey foreign key (passage_id, eleve_id)
        references public.carnet_passage (id, eleve_id) on delete set null (passage_id)
);
comment on table public.question_quiz is
    'Question de quiz d''un carnet : QCM, vrai/faux ou reponse courte.';

create index if not exists question_quiz_carnet_idx on public.question_quiz (carnet_id, created_at);

create table if not exists public.tentative_quiz (
    id uuid primary key default gen_random_uuid(),
    carnet_id uuid not null,
    eleve_id uuid not null,
    nb_questions integer not null check (nb_questions between 1 and 300),
    nb_correctes integer not null check (nb_correctes between 0 and nb_questions),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint tentative_quiz_carnet_fkey foreign key (carnet_id, eleve_id)
        references public.carnet (id, eleve_id) on delete cascade
);
comment on table public.tentative_quiz is 'Score d''un passage de quiz.';

create index if not exists tentative_quiz_carnet_idx on public.tentative_quiz (carnet_id, created_at desc);

-- updated_at
drop trigger if exists trg_fiche_updated_at on public.fiche;
create trigger trg_fiche_updated_at before update on public.fiche
    for each row execute function public.set_updated_at();
drop trigger if exists trg_revision_fiche_updated_at on public.revision_fiche;
create trigger trg_revision_fiche_updated_at before update on public.revision_fiche
    for each row execute function public.set_updated_at();
drop trigger if exists trg_question_quiz_updated_at on public.question_quiz;
create trigger trg_question_quiz_updated_at before update on public.question_quiz
    for each row execute function public.set_updated_at();
drop trigger if exists trg_tentative_quiz_updated_at on public.tentative_quiz;
create trigger trg_tentative_quiz_updated_at before update on public.tentative_quiz
    for each row execute function public.set_updated_at();

-- Limites par carnet et par eleve.
create or replace function public.verifier_limites_carnet_n3()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_table_name = 'fiche' then
        if (select count(*) from public.fiche f where f.carnet_id = new.carnet_id) >= 500 then
            raise exception 'Limite de 500 fiches par carnet atteinte.'
                using errcode = 'PT413', detail = 'fiche_limit_reached';
        end if;
        if (select count(*) from public.fiche f where f.eleve_id = new.eleve_id) >= 3000 then
            raise exception 'Limite de 3 000 fiches atteinte.'
                using errcode = 'PT413', detail = 'fiche_total_limit_reached';
        end if;
    elsif tg_table_name = 'question_quiz' then
        if (select count(*) from public.question_quiz q where q.carnet_id = new.carnet_id) >= 300 then
            raise exception 'Limite de 300 questions par carnet atteinte.'
                using errcode = 'PT413', detail = 'question_limit_reached';
        end if;
    end if;
    return new;
end;
$$;
revoke all on function public.verifier_limites_carnet_n3() from public, anon, authenticated;

drop trigger if exists trg_fiche_limites on public.fiche;
create trigger trg_fiche_limites before insert on public.fiche
    for each row execute function public.verifier_limites_carnet_n3();
drop trigger if exists trg_question_quiz_limites on public.question_quiz;
create trigger trg_question_quiz_limites before insert on public.question_quiz
    for each row execute function public.verifier_limites_carnet_n3();

-- ---------------------------------------------------------------------------
-- C. Droits et RLS
-- ---------------------------------------------------------------------------
alter table public.fiche enable row level security;
alter table public.revision_fiche enable row level security;
alter table public.question_quiz enable row level security;
alter table public.tentative_quiz enable row level security;

revoke all on table public.fiche from public, anon, authenticated;
revoke all on table public.revision_fiche from public, anon, authenticated;
revoke all on table public.question_quiz from public, anon, authenticated;
revoke all on table public.tentative_quiz from public, anon, authenticated;

-- La progression (boite, dates, compteurs) ne s'ecrit que par reviser_fiche.
grant select, delete on table public.fiche to authenticated;
grant insert (carnet_id, eleve_id, recto, verso, passage_id) on table public.fiche to authenticated;
grant update (recto, verso, passage_id) on table public.fiche to authenticated;
grant select on table public.revision_fiche to authenticated;
grant select, delete on table public.question_quiz to authenticated;
grant insert (carnet_id, eleve_id, type, enonce, choix, reponses_acceptees, explication, passage_id)
    on table public.question_quiz to authenticated;
grant update (enonce, choix, reponses_acceptees, explication, passage_id)
    on table public.question_quiz to authenticated;
grant select, insert, delete on table public.tentative_quiz to authenticated;

do $$
declare
    v_table text;
begin
    foreach v_table in array array['fiche', 'revision_fiche', 'question_quiz', 'tentative_quiz'] loop
        execute format('drop policy if exists %I on public.%I', v_table || '_select', v_table);
        execute format('drop policy if exists %I on public.%I', v_table || '_insert', v_table);
        execute format('drop policy if exists %I on public.%I', v_table || '_update', v_table);
        execute format('drop policy if exists %I on public.%I', v_table || '_delete', v_table);
        execute format(
            'create policy %I on public.%I for select to authenticated
                 using (eleve_id = public.current_eleve_id())',
            v_table || '_select', v_table);
    end loop;
    foreach v_table in array array['fiche', 'question_quiz', 'tentative_quiz'] loop
        execute format(
            'create policy %I on public.%I for insert to authenticated
                 with check (eleve_id = public.current_eleve_id())',
            v_table || '_insert', v_table);
        execute format(
            'create policy %I on public.%I for delete to authenticated
                 using (eleve_id = public.current_eleve_id())',
            v_table || '_delete', v_table);
    end loop;
    foreach v_table in array array['fiche', 'question_quiz'] loop
        execute format(
            'create policy %I on public.%I for update to authenticated
                 using (eleve_id = public.current_eleve_id())
                 with check (eleve_id = public.current_eleve_id())',
            v_table || '_update', v_table);
    end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- D. Revision et file du jour
-- ---------------------------------------------------------------------------
create or replace function public.reviser_fiche(p_fiche_id uuid, p_resultat text)
returns table (boite smallint, prochaine_revision date)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid := public.current_eleve_id();
    v_boite smallint;
    v_nouvelle smallint;
    v_prochaine date;
begin
    if v_eleve_id is null then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403';
    end if;
    if p_resultat is null or p_resultat not in ('su', 'rate') then
        raise exception 'Resultat invalide.' using errcode = 'PT422', detail = 'revision_resultat_invalid';
    end if;

    select f.boite into v_boite
    from public.fiche f
    where f.id = p_fiche_id and f.eleve_id = v_eleve_id
    for update;
    if v_boite is null then
        raise exception 'Fiche introuvable.' using errcode = 'PT404';
    end if;

    if p_resultat = 'su' then
        v_nouvelle := least(v_boite + 1, 5);
        -- Boite 2 -> 1 jour, 3 -> 2, 4 -> 4, 5 -> 8 ; deja en 5 -> 16 jours.
        v_prochaine := public.date_benin()
            + case when v_boite = 5 then 16 else (2 ^ (v_nouvelle - 2))::integer end;
    else
        v_nouvelle := 1;
        v_prochaine := public.date_benin();
    end if;

    update public.fiche f
    set boite = v_nouvelle,
        prochaine_revision = v_prochaine,
        nb_revisions = f.nb_revisions + 1,
        nb_reussites = f.nb_reussites + (p_resultat = 'su')::integer,
        derniere_revision = now()
    where f.id = p_fiche_id;

    insert into public.revision_fiche (fiche_id, eleve_id, resultat, boite_avant)
    values (p_fiche_id, v_eleve_id, p_resultat, v_boite);

    return query select v_nouvelle, v_prochaine;
end;
$$;

revoke all on function public.reviser_fiche(uuid, text) from public, anon;
grant execute on function public.reviser_fiche(uuid, text) to authenticated;

-- File du jour, sous les droits de l'appelant (RLS) : fiches dont la date de
-- revision est passee, les plus en retard et les moins sues d'abord.
create or replace function public.fiches_a_reviser(p_carnet_id uuid default null, p_limite integer default 50)
returns table (
    id uuid,
    carnet_id uuid,
    carnet_titre text,
    recto text,
    verso text,
    passage_id uuid,
    boite smallint,
    prochaine_revision date
)
language sql
stable
security invoker
set search_path = ''
as $$
    select f.id, f.carnet_id, c.titre, f.recto, f.verso, f.passage_id, f.boite, f.prochaine_revision
    from public.fiche f
    join public.carnet c on c.id = f.carnet_id
    where f.prochaine_revision <= public.date_benin()
      and (p_carnet_id is null or f.carnet_id = p_carnet_id)
    order by f.prochaine_revision, f.boite, f.created_at
    limit least(greatest(coalesce(p_limite, 50), 1), 200);
$$;

revoke all on function public.fiches_a_reviser(uuid, integer) from public, anon;
grant execute on function public.fiches_a_reviser(uuid, integer) to authenticated;

create or replace function public.nombre_fiches_a_reviser()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
    select count(*)::integer from public.fiche f
    where f.prochaine_revision <= public.date_benin();
$$;

revoke all on function public.nombre_fiches_a_reviser() from public, anon;
grant execute on function public.nombre_fiches_a_reviser() to authenticated;

commit;
