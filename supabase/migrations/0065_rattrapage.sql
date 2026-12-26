-- 0065 — Séance de rattrapage sur les questions les plus ratées d'un quiz de classe (étape 5)
--
-- Une séance par quiz envoyé. Une étape par question à reprendre : un rappel, un exemple, puis
-- une nouvelle question. Eureka peut la proposer ; rien n'est envoyé sans la relecture du
-- professeur. Chaque élève reçoit seulement les étapes des questions qu'il a ratées.
-- Cela ne compte jamais dans la moyenne.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- Sans begin/commit : Supabase exécute déjà chaque fichier dans une transaction.

create table if not exists public.rattrapage_classe (
    id uuid primary key default gen_random_uuid(),
    quiz_id uuid not null unique references public.quiz_classe (id) on delete cascade,
    -- [{"question_id", "rappel", "exemple", "enonce", "choix", "bonne", "explication", "confirmee"}]
    etapes jsonb not null check (jsonb_typeof(etapes) = 'array' and pg_column_size(etapes) <= 100000),
    -- null : brouillon, visible du personnel seulement.
    publie_le timestamptz,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now()
);
create index if not exists rattrapage_classe_auteur_idx on public.rattrapage_classe (auteur_id);

-- Le dernier passage de l'élève : la séance peut se refaire.
create table if not exists public.rattrapage_copie (
    rattrapage_id uuid not null references public.rattrapage_classe (id) on delete cascade,
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    bonnes smallint not null check (bonnes >= 0),
    total smallint not null check (total between 1 and 5),
    fait_le timestamptz not null default now(),
    primary key (rattrapage_id, eleve_id),
    constraint rattrapage_copie_bonnes check (bonnes <= total)
);
create index if not exists rattrapage_copie_eleve_idx on public.rattrapage_copie (eleve_id);

alter table public.rattrapage_classe enable row level security;
alter table public.rattrapage_copie enable row level security;
revoke all on table public.rattrapage_classe, public.rattrapage_copie from public, anon, authenticated;

-- 1. Aides internes ----------------------------------------------------------------------------------
create or replace function public.etapes_rattrapage_valides(p_quiz_id uuid, p_etapes jsonb)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
    v jsonb;
begin
    if jsonb_typeof(p_etapes) is distinct from 'array' or pg_column_size(p_etapes) > 100000 then
        return false;
    end if;
    if jsonb_array_length(p_etapes) not between 1 and 5
       or (select count(distinct e.value->>'question_id') from jsonb_array_elements(p_etapes) e) <> jsonb_array_length(p_etapes) then
        return false;
    end if;
    for v in select e.value from jsonb_array_elements(p_etapes) e loop
        if not exists (select 1 from public.quiz_classe_question q
                        where q.quiz_id = p_quiz_id and q.id::text = v->>'question_id')
           or jsonb_typeof(v->'rappel') is distinct from 'string' or char_length(btrim(v->>'rappel')) not between 1 and 1500
           or jsonb_typeof(v->'exemple') is distinct from 'string' or char_length(btrim(v->>'exemple')) not between 1 and 2000
           or jsonb_typeof(v->'enonce') is distinct from 'string' or char_length(btrim(v->>'enonce')) not between 1 and 500
           or jsonb_typeof(v->'explication') is distinct from 'string' or char_length(btrim(v->>'explication')) not between 1 and 1000
           or jsonb_typeof(v->'choix') is distinct from 'array'
           or coalesce(v->>'bonne', '') !~ '^[1-5]$' then
            return false;
        end if;
        if jsonb_array_length(v->'choix') not between 2 and 5
           or (v->>'bonne')::integer > jsonb_array_length(v->'choix')
           or exists (select 1 from jsonb_array_elements(v->'choix') c
                       where jsonb_typeof(c.value) <> 'string' or char_length(btrim(c.value #>> '{}')) not between 1 and 200)
           or (select count(distinct lower(btrim(c))) from jsonb_array_elements_text(v->'choix') c) <> jsonb_array_length(v->'choix') then
            return false;
        end if;
    end loop;
    return true;
end;
$$;

-- Étapes des questions ratées ou laissées vides. Rien tant que l'élève n'a pas rendu le quiz.
create or replace function public.etapes_rattrapage_eleve(p_rattrapage_id uuid, p_eleve_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(jsonb_agg(e.value order by e.n), '[]')
      from public.rattrapage_classe r
     cross join lateral jsonb_array_elements(r.etapes) with ordinality e (value, n)
      join public.quiz_classe_question q on q.quiz_id = r.quiz_id and q.id::text = e.value->>'question_id'
      join public.quiz_classe_reponse p on p.question_id = q.id and p.eleve_id = p_eleve_id
     where r.id = p_rattrapage_id and p.choix is distinct from q.bonne;
$$;

-- 2. Le professeur -----------------------------------------------------------------------------------
-- null : aucune séance pour ce quiz.
create or replace function public.lire_rattrapage(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v public.quiz_classe%rowtype;
begin
    select q.* into v from public.quiz_classe q where q.id = p_quiz_id;
    if auth.uid() is null or v.id is null
       or not (public.est_vie_scolaire(v.classe_id) or public.can_manage_class(v.classe_id)) then
        raise exception 'Quiz introuvable.' using errcode = 'PT404', detail = 'quiz_introuvable';
    end if;
    return (
        select jsonb_build_object(
            'etapes', r.etapes, 'publie_le', r.publie_le,
            'modifiable', public.peut_noter_matiere(v.classe_id, v.matiere_id),
            -- Seulement les élèves qui ont quelque chose à reprendre.
            'eleves', coalesce((
                select jsonb_agg(jsonb_build_object('eleve_id', e.eleve_id, 'nom', e.nom, 'prenom', e.prenom,
                           'a_reprendre', n.nb, 'bonnes', c.bonnes, 'total', c.total) order by e.nom, e.prenom, e.eleve_id)
                  from public.eleves_de_classe(v.classe_id) e
                 cross join lateral (select jsonb_array_length(public.etapes_rattrapage_eleve(r.id, e.eleve_id)) as nb) n
                  left join public.rattrapage_copie c on c.rattrapage_id = r.id and c.eleve_id = e.eleve_id
                 where e.actif and n.nb > 0), '[]'))
          from public.rattrapage_classe r where r.quiz_id = v.id);
end;
$$;

create or replace function public.enregistrer_rattrapage(p_quiz_id uuid, p_etapes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.quiz_classe%rowtype;
begin
    select q.* into v from public.quiz_classe q where q.id = p_quiz_id for update;
    if not found then
        raise exception 'Quiz introuvable.' using errcode = 'PT404', detail = 'quiz_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    if v.publie_le is null or not public.etapes_rattrapage_valides(v.id, p_etapes) then
        raise exception 'Séance invalide.' using errcode = 'PT422', detail = 'rattrapage_invalide';
    end if;
    insert into public.rattrapage_classe as r (quiz_id, etapes, auteur_id) values (v.id, p_etapes, auth.uid())
    on conflict (quiz_id) do update set etapes = excluded.etapes, auteur_id = excluded.auteur_id where r.publie_le is null;
    -- Des élèves ont pu commencer : la séance ne change plus.
    if not found then
        raise exception 'Séance déjà envoyée.' using errcode = 'PT409', detail = 'rattrapage_envoye';
    end if;
end;
$$;

create or replace function public.publier_rattrapage(p_quiz_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.quiz_classe%rowtype;
begin
    select q.* into v from public.quiz_classe q join public.rattrapage_classe r on r.quiz_id = q.id where q.id = p_quiz_id;
    if not found then
        raise exception 'Séance introuvable.' using errcode = 'PT404', detail = 'rattrapage_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    update public.rattrapage_classe r set publie_le = now() where r.quiz_id = v.id and r.publie_le is null;
end;
$$;

create or replace function public.supprimer_rattrapage(p_quiz_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.quiz_classe%rowtype;
begin
    select q.* into v from public.quiz_classe q join public.rattrapage_classe r on r.quiz_id = q.id where q.id = p_quiz_id;
    if not found then
        raise exception 'Séance introuvable.' using errcode = 'PT404', detail = 'rattrapage_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    delete from public.rattrapage_classe r where r.quiz_id = v.id;
end;
$$;

-- 3. L'élève -------------------------------------------------------------------------------------------
create or replace function public.mes_rattrapages()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
begin
    return coalesce((
        select jsonb_agg(jsonb_build_object('id', z.id, 'matiere', z.matiere, 'titre', z.titre, 'nb_etapes', z.nb,
                   'bonnes', z.bonnes, 'total', z.total) order by z.bonnes is not null, z.publie_le desc, z.id)
          from (select r.id, r.publie_le, q.titre, m.nom::text as matiere, n.nb, c.bonnes, c.total
                  from public.classes_actives_eleve(v_eleve) a
                  join public.quiz_classe q on q.classe_id = a.classe_id
                  join public.rattrapage_classe r on r.quiz_id = q.id and r.publie_le is not null
                  join public.matiere m on m.id = q.matiere_id
                 cross join lateral (select jsonb_array_length(public.etapes_rattrapage_eleve(r.id, v_eleve)) as nb) n
                  left join public.rattrapage_copie c on c.rattrapage_id = r.id and c.eleve_id = v_eleve
                 where n.nb > 0
                 order by c.bonnes is not null, r.publie_le desc, r.id limit 20) z), '[]');
end;
$$;

-- Avec les bonnes réponses : l'écran corrige à chaque étape.
create or replace function public.ouvrir_rattrapage(p_rattrapage_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
    v_etapes jsonb := '[]';
    v public.quiz_classe%rowtype;
begin
    select q.* into v from public.rattrapage_classe r
      join public.quiz_classe q on q.id = r.quiz_id
      join public.classes_actives_eleve(v_eleve) a on a.classe_id = q.classe_id
     where r.id = p_rattrapage_id and r.publie_le is not null;
    if found then
        v_etapes := public.etapes_rattrapage_eleve(p_rattrapage_id, v_eleve);
    end if;
    if v_etapes = '[]' then
        raise exception 'Séance introuvable.' using errcode = 'PT404', detail = 'rattrapage_introuvable';
    end if;
    return jsonb_build_object('id', p_rattrapage_id, 'titre', v.titre, 'etapes', v_etapes,
        'matiere', (select m.nom from public.matiere m where m.id = v.matiere_id));
end;
$$;

-- p_reponses : [{"question_id", "choix"}], le premier essai de chaque étape. Corrigé ici.
create or replace function public.rendre_rattrapage(p_rattrapage_id uuid, p_reponses jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_etapes jsonb := public.ouvrir_rattrapage(p_rattrapage_id)->'etapes';
    v_total integer := jsonb_array_length(v_etapes);
    v_bonnes integer;
begin
    if jsonb_typeof(p_reponses) is distinct from 'array' then
        raise exception 'Réponses invalides.' using errcode = 'PT422', detail = 'reponses_invalides';
    end if;
    -- Une réponse par étape, ni plus ni moins.
    if jsonb_array_length(p_reponses) <> v_total
       or (select count(distinct e.value->>'question_id') from jsonb_array_elements(v_etapes) e
             join jsonb_array_elements(p_reponses) r on r.value->>'question_id' = e.value->>'question_id') <> v_total then
        raise exception 'Réponses invalides.' using errcode = 'PT422', detail = 'reponses_invalides';
    end if;
    select count(*) into v_bonnes from jsonb_array_elements(v_etapes) e
      join jsonb_array_elements(p_reponses) r on r.value->>'question_id' = e.value->>'question_id'
     where r.value->>'choix' = e.value->>'bonne';
    insert into public.rattrapage_copie (rattrapage_id, eleve_id, bonnes, total)
    values (p_rattrapage_id, public.current_eleve_id(), v_bonnes, v_total)
    on conflict (rattrapage_id, eleve_id) do update
       set bonnes = excluded.bonnes, total = excluded.total, fait_le = now();
    return jsonb_build_object('bonnes', v_bonnes, 'total', v_total);
end;
$$;

do $$
declare
    f text;
begin
    foreach f in array array[
        'lire_rattrapage(uuid)', 'enregistrer_rattrapage(uuid, jsonb)', 'publier_rattrapage(uuid)',
        'supprimer_rattrapage(uuid)', 'mes_rattrapages()', 'ouvrir_rattrapage(uuid)', 'rendre_rattrapage(uuid, jsonb)']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;
-- Utiles aux fonctions ci-dessus seulement.
revoke all on function public.etapes_rattrapage_valides(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.etapes_rattrapage_eleve(uuid, uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
