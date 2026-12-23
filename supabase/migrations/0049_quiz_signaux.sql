-- =============================================================================
-- 0049 — Élèves à surveiller et quiz de classe (E6)
--
-- 1. Élèves à surveiller : notes en baisse, moyenne récente faible, absences. Calcul simple
--    et expliqué, sans IA. Lu par les professeurs de la classe et la direction seulement.
-- 2. Quiz de classe : le professeur de la matière l'écrit (ou le fait proposer par l'IA, à
--    partir du seul texte du cours), le relit, puis l'envoie. L'élève répond une fois ; la
--    correction se fait ici, et les réponses ne lui sont montrées qu'après.
--    Un quiz ne compte jamais dans la moyenne.
-- 3. Quota d'IA par professeur et par jour, vérifié avant l'appel.
-- 4. Un quiz envoyé entre dans le fil de nouveautés (0047, 0048).
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Élèves à surveiller -------------------------------------------------------------------------
-- Une classe, ou toute l'école (direction seulement).
create or replace function public.eleves_a_surveiller(p_etablissement_id uuid, p_classe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_jour constant date := public.aujourdhui_ecole();
    v_classes uuid[];
begin
    if auth.uid() is null or (p_etablissement_id is null) = (p_classe_id is null)
       or (p_classe_id is not null
           and not (public.est_vie_scolaire(p_classe_id) or public.can_manage_class(p_classe_id)))
       or (p_etablissement_id is not null and public.ma_fonction_etablissement(p_etablissement_id) is null) then
        raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    select coalesce(array_agg(c.id), '{}') into v_classes from public.classe c
     where c.id = p_classe_id or (c.etablissement_id = p_etablissement_id and not c.annee_close);

    return (
        with eleves as materialized (
            select c.id as classe_id, c.nom::text as classe, e.inscription_id, e.eleve_id, e.nom, e.prenom,
                   count(*) over (partition by c.id) as effectif
              from public.classe c cross join lateral public.eleves_de_classe(c.id) e
             where c.id = any (v_classes) and e.actif
        ),
        notes as materialized (
            select e.inscription_id, e.effectif, v.matiere_id, m.nom::text as matiere, v.id, v.date_evaluation as jour,
                   n.valeur * 20 / v.bareme as sur20,
                   avg(n.valeur * 20 / v.bareme) over (partition by v.id) as classe,
                   row_number() over (partition by e.inscription_id, v.matiere_id
                                      order by v.date_evaluation desc, v.id) as rang
              from public.evaluation v
              join public.evaluation_note n on n.evaluation_id = v.id and n.statut = 'note'
              join eleves e on e.inscription_id = n.inscription_id
              join public.matiere m on m.id = v.matiere_id and m.code is distinct from 'CON'
             where v.classe_id = any (v_classes) and v.publiee_le is not null and v.date_evaluation <= v_jour
        ),
        -- Les deux dernières notes d'une matière, contre les précédentes. Un devoir raté par
        -- toute la classe n'est pas une baisse de l'élève : à partir de 5 élèves, on compare aussi à elle.
        baisses as (
            select n.inscription_id,
                   jsonb_agg(jsonb_build_object('matiere', n.matiere, 'avant', n.avant, 'apres', n.apres)
                             order by n.avant - n.apres desc, n.matiere) as liste, count(*) as nb
              from (select x.inscription_id, x.matiere, x.effectif,
                           round(avg(x.sur20) filter (where x.rang > 2), 2) as avant,
                           round(avg(x.sur20) filter (where x.rang <= 2), 2) as apres,
                           avg(x.sur20 - x.classe) filter (where x.rang > 2)
                             - avg(x.sur20 - x.classe) filter (where x.rang <= 2) as recul
                      from notes x group by x.inscription_id, x.matiere_id, x.matiere, x.effectif) n
             where n.avant - n.apres >= 3 and (n.effectif < 5 or n.recul >= 2)
             group by n.inscription_id
        ),
        recentes as (
            select n.inscription_id, round(avg(n.sur20), 2) as moyenne, count(*) as nb
              from notes n where n.jour >= v_jour - 90 group by 1 having count(*) >= 3
        ),
        faibles as (
            select x.inscription_id,
                   jsonb_agg(jsonb_build_object('matiere', x.matiere, 'moyenne', x.moyenne) order by x.moyenne, x.matiere)
                       filter (where x.n <= 3) as liste
              from (select n.inscription_id, n.matiere, round(avg(n.sur20), 2) as moyenne,
                           row_number() over (partition by n.inscription_id order by avg(n.sur20), n.matiere) as n
                      from notes n where n.jour >= v_jour - 90
                     group by n.inscription_id, n.matiere_id, n.matiere having avg(n.sur20) < 10) x
             group by 1
        ),
        manques as (
            select x.inscription_id, count(*) filter (where x.statut = 'absent') as absences,
                   count(*) filter (where x.statut = 'absent' and not x.justifie) as non_justifiees
              from public.appel a join public.appel_absence x on x.appel_id = a.id
             where a.classe_id = any (v_classes) and a.jour between v_jour - 30 and v_jour
             group by 1
        ),
        ratees as (
            select n.inscription_id, count(*) as nb
              from public.evaluation v join public.evaluation_note n on n.evaluation_id = v.id and n.statut = 'absent'
             where v.classe_id = any (v_classes) and v.publiee_le is not null
               and v.date_evaluation between v_jour - 60 and v_jour
             group by 1
        ),
        bilan as (
            select e.*, b.liste as baisses, r.moyenne, f.liste as faibles,
                   coalesce(a.absences, 0) as absences, coalesce(a.non_justifiees, 0) as non_justifiees,
                   coalesce(t.nb, 0) as evaluations_manquees,
                   least(coalesce(b.nb, 0), 2) * 2
                   + case when r.moyenne < 8 then 2 when r.moyenne < 10 then 1 else 0 end
                   + case when a.non_justifiees >= 2 or a.absences >= 4 then 2 else 0 end
                   + case when t.nb >= 2 then 1 else 0 end as score
              from eleves e
              left join baisses b on b.inscription_id = e.inscription_id
              left join recentes r on r.inscription_id = e.inscription_id
              left join faibles f on f.inscription_id = e.inscription_id
              left join manques a on a.inscription_id = e.inscription_id
              left join ratees t on t.inscription_id = e.inscription_id
        )
        select coalesce(jsonb_agg(jsonb_build_object(
                   'eleve_id', b.eleve_id, 'nom', b.nom, 'prenom', b.prenom, 'classe_id', b.classe_id, 'classe', b.classe,
                   'urgent', b.score >= 4, 'moyenne', b.moyenne, 'baisses', coalesce(b.baisses, '[]'),
                   'faibles', case when b.moyenne < 10 then coalesce(b.faibles, '[]') else '[]' end,
                   'absences', b.absences, 'non_justifiees', b.non_justifiees,
                   'evaluations_manquees', b.evaluations_manquees,
                   -- Les 8 dernières notes, de la plus ancienne à la plus récente.
                   'notes', coalesce((
                       select jsonb_agg(jsonb_build_object('jour', z.jour, 'matiere', z.matiere, 'valeur', round(z.sur20, 2))
                                  order by z.jour, z.id)
                         from (select n.* from notes n where n.inscription_id = b.inscription_id
                                order by n.jour desc, n.id desc limit 8) z), '[]'))
                   order by b.score desc, b.moyenne nulls last, b.nom, b.prenom, b.inscription_id), '[]')
          from bilan b where b.score > 0);
end;
$$;

-- 2. Quiz : tables ---------------------------------------------------------------------------------
create table if not exists public.quiz_classe (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    titre text not null check (char_length(titre) between 1 and 120),
    -- null : brouillon, invisible des élèves.
    publie_le timestamptz,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now()
);
create index if not exists quiz_classe_classe_idx on public.quiz_classe (classe_id, created_at desc);
create index if not exists quiz_classe_matiere_idx on public.quiz_classe (matiere_id);

create table if not exists public.quiz_classe_question (
    id uuid primary key default gen_random_uuid(),
    quiz_id uuid not null references public.quiz_classe (id) on delete cascade,
    ordre smallint not null check (ordre between 1 and 20),
    enonce text not null check (char_length(enonce) between 1 and 500),
    -- Vrai ou faux : les deux choix « Vrai » et « Faux ».
    choix text[] not null check (cardinality(choix) between 2 and 5),
    bonne smallint not null,
    explication text check (char_length(explication) between 1 and 1000),
    constraint quiz_classe_question_ordre_unique unique (quiz_id, ordre),
    constraint quiz_classe_question_bonne check (bonne between 1 and cardinality(choix))
);

create table if not exists public.quiz_classe_copie (
    quiz_id uuid not null references public.quiz_classe (id) on delete cascade,
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    bonnes smallint not null check (bonnes >= 0),
    rendue_le timestamptz not null default now(),
    primary key (quiz_id, eleve_id)
);
create index if not exists quiz_classe_copie_eleve_idx on public.quiz_classe_copie (eleve_id);

create table if not exists public.quiz_classe_reponse (
    question_id uuid not null references public.quiz_classe_question (id) on delete cascade,
    quiz_id uuid not null,
    eleve_id uuid not null,
    -- null : sans réponse.
    choix smallint check (choix between 1 and 5),
    primary key (question_id, eleve_id),
    constraint quiz_classe_reponse_copie_fkey foreign key (quiz_id, eleve_id)
        references public.quiz_classe_copie (quiz_id, eleve_id) on delete cascade
);
create index if not exists quiz_classe_reponse_copie_idx on public.quiz_classe_reponse (quiz_id, eleve_id);

create table if not exists public.usage_ia_professeur (
    utilisateur_id uuid not null references public.utilisateur (id) on delete cascade,
    jour date not null,
    nb integer not null check (nb >= 0),
    primary key (utilisateur_id, jour)
);

alter table public.quiz_classe enable row level security;
alter table public.quiz_classe_question enable row level security;
alter table public.quiz_classe_copie enable row level security;
alter table public.quiz_classe_reponse enable row level security;
alter table public.usage_ia_professeur enable row level security;
revoke all on table public.quiz_classe, public.quiz_classe_question, public.quiz_classe_copie,
    public.quiz_classe_reponse, public.usage_ia_professeur from public, anon, authenticated;

-- 3. Quiz : le professeur ----------------------------------------------------------------------------
create or replace function public.reserver_ia_professeur(p_classe_id uuid, p_matiere_id uuid, p_limite integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_limite integer := least(greatest(coalesce(p_limite, 0), 0), 50);
    v_nb integer;
begin
    perform public.exiger_enseignement(p_classe_id, p_matiere_id);
    insert into public.usage_ia_professeur as u (utilisateur_id, jour, nb)
    values (auth.uid(), public.aujourdhui_ecole(), 1)
    on conflict (utilisateur_id, jour) do update set nb = u.nb + 1 where u.nb < v_limite
    returning u.nb into v_nb;
    if v_nb is null or v_nb > v_limite then
        raise exception 'Limite quotidienne atteinte.' using errcode = 'PT429', detail = 'ia_quota_reached';
    end if;
    return v_limite - v_nb;
end;
$$;

-- Rend l'essai quand l'IA n'a rien produit.
create or replace function public.annuler_ia_professeur()
returns void
language sql
security definer
set search_path = ''
as $$
    update public.usage_ia_professeur u set nb = u.nb - 1
     where u.utilisateur_id = auth.uid() and u.jour = public.aujourdhui_ecole() and u.nb > 0;
$$;

create or replace function public.lister_quiz_classe(p_classe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or p_classe_id is null
       or not (public.est_vie_scolaire(p_classe_id) or public.can_manage_class(p_classe_id)) then
        raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                   'id', q.id, 'matiere_id', q.matiere_id, 'matiere', m.nom, 'titre', q.titre, 'publie_le', q.publie_le,
                   'modifiable', public.peut_noter_matiere(p_classe_id, q.matiere_id),
                   'nb_questions', (select count(*) from public.quiz_classe_question x where x.quiz_id = q.id),
                   'nb_eleves', (select count(*) from public.eleves_de_classe(p_classe_id) e where e.actif),
                   'nb_copies', s.nb, 'reussite', s.reussite)
                   order by q.publie_le is not null, q.created_at desc, q.id)
          from public.quiz_classe q
          join public.matiere m on m.id = q.matiere_id
         cross join lateral (
            select count(*) as nb,
                   round(100.0 * sum(c.bonnes) / nullif(count(*) * (
                       select count(*) from public.quiz_classe_question x where x.quiz_id = q.id), 0)) as reussite
              from public.quiz_classe_copie c
              join public.eleves_de_classe(p_classe_id) e on e.eleve_id = c.eleve_id and e.actif
             where c.quiz_id = q.id) s
         where q.classe_id = p_classe_id), '[]');
end;
$$;

-- Questions et bonnes réponses, avec ce que la classe a répondu.
create or replace function public.lire_quiz_classe(p_quiz_id uuid)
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
    -- Même réponse pour un quiz inconnu ou d'une autre école.
    if auth.uid() is null or v.id is null
       or not (public.est_vie_scolaire(v.classe_id) or public.can_manage_class(v.classe_id)) then
        raise exception 'Quiz introuvable.' using errcode = 'PT404', detail = 'quiz_introuvable';
    end if;
    return (
        with eleves as materialized (
            select e.eleve_id, e.nom, e.prenom from public.eleves_de_classe(v.classe_id) e where e.actif
        ),
        reponses as materialized (
            select r.question_id, r.choix from public.quiz_classe_reponse r
              join eleves e on e.eleve_id = r.eleve_id where r.quiz_id = v.id
        )
        select jsonb_build_object(
            'id', v.id, 'matiere_id', v.matiere_id, 'titre', v.titre, 'publie_le', v.publie_le,
            'matiere', (select m.nom from public.matiere m where m.id = v.matiere_id),
            'modifiable', public.peut_noter_matiere(v.classe_id, v.matiere_id),
            'questions', coalesce((
                select jsonb_agg(jsonb_build_object(
                           'id', x.id, 'enonce', x.enonce, 'choix', x.choix, 'bonne', x.bonne, 'explication', x.explication,
                           'nb_reponses', (select count(*) from reponses r where r.question_id = x.id),
                           -- Nombre d'élèves pour chaque choix, dans l'ordre des choix.
                           'repartition', (select jsonb_agg((select count(*) from reponses r
                                                              where r.question_id = x.id and r.choix = n) order by n)
                                             from generate_series(1, cardinality(x.choix)) n)) order by x.ordre)
                  from public.quiz_classe_question x where x.quiz_id = v.id), '[]'),
            'eleves', coalesce((
                select jsonb_agg(jsonb_build_object('eleve_id', e.eleve_id, 'nom', e.nom, 'prenom', e.prenom, 'bonnes', c.bonnes)
                           order by e.nom, e.prenom, e.eleve_id)
                  from eleves e left join public.quiz_classe_copie c on c.quiz_id = v.id and c.eleve_id = e.eleve_id), '[]')));
end;
$$;

-- p_quiz_id null : nouveau brouillon. p_questions : [{"enonce", "choix", "bonne", "explication"}].
create or replace function public.enregistrer_quiz_classe(
    p_quiz_id uuid, p_classe_id uuid, p_matiere_id uuid, p_titre text, p_questions jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_titre text := btrim(coalesce(p_titre, ''));
    v public.quiz_classe%rowtype;
    v_id uuid;
begin
    perform public.exiger_enseignement(p_classe_id, p_matiere_id);
    if char_length(v_titre) not between 1 and 120 or jsonb_typeof(p_questions) is distinct from 'array'
       or jsonb_array_length(p_questions) not between 1 and 20
       or exists (
            select 1 from jsonb_to_recordset(p_questions) as x (enonce text, choix text[], bonne integer, explication text)
             where char_length(btrim(coalesce(x.enonce, ''))) not between 1 and 500
                or x.choix is null or cardinality(x.choix) not between 2 and 5
                or x.bonne is null or x.bonne not between 1 and cardinality(x.choix)
                or char_length(x.explication) > 1000
                or exists (select 1 from unnest(x.choix) c where c is null or char_length(btrim(c)) not between 1 and 200)
                or (select count(distinct lower(btrim(c))) from unnest(x.choix) c) <> cardinality(x.choix)) then
        raise exception 'Quiz invalide.' using errcode = 'PT422', detail = 'quiz_invalide';
    end if;
    if p_quiz_id is null then
        if (select count(*) from public.quiz_classe q where q.classe_id = p_classe_id) >= 100 then
            raise exception 'Trop de quiz.' using errcode = 'PT409', detail = 'quiz_pleins';
        end if;
        insert into public.quiz_classe (classe_id, matiere_id, titre, auteur_id)
        values (p_classe_id, p_matiere_id, v_titre, auth.uid()) returning id into v_id;
    else
        select q.* into v from public.quiz_classe q where q.id = p_quiz_id and q.classe_id = p_classe_id for update;
        if not found then
            raise exception 'Quiz introuvable.' using errcode = 'PT404', detail = 'quiz_introuvable';
        end if;
        perform public.exiger_enseignement(v.classe_id, v.matiere_id);
        -- Des élèves ont pu répondre : les questions ne changent plus.
        if v.publie_le is not null then
            raise exception 'Quiz déjà envoyé.' using errcode = 'PT409', detail = 'quiz_envoye';
        end if;
        update public.quiz_classe q set titre = v_titre, matiere_id = p_matiere_id where q.id = v.id;
        delete from public.quiz_classe_question x where x.quiz_id = v.id;
        v_id := v.id;
    end if;
    insert into public.quiz_classe_question (quiz_id, ordre, enonce, choix, bonne, explication)
    select v_id, x.n, btrim(x.q->>'enonce'),
           array(select btrim(c.t) from jsonb_array_elements_text(x.q->'choix') with ordinality c (t, n) order by c.n),
           (x.q->>'bonne')::smallint, nullif(btrim(x.q->>'explication'), '')
      from jsonb_array_elements(p_questions) with ordinality x (q, n);
    return v_id;
end;
$$;

create or replace function public.publier_quiz_classe(p_quiz_id uuid)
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
    update public.quiz_classe q set publie_le = now() where q.id = v.id and q.publie_le is null;
end;
$$;

create or replace function public.supprimer_quiz_classe(p_quiz_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.quiz_classe%rowtype;
begin
    select q.* into v from public.quiz_classe q where q.id = p_quiz_id;
    if not found then
        raise exception 'Quiz introuvable.' using errcode = 'PT404', detail = 'quiz_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    delete from public.quiz_classe q where q.id = v.id;
end;
$$;

-- 4. Quiz : l'élève et ses parents -----------------------------------------------------------------------
create or replace function public.mes_quiz_classe(p_eleve_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := case when p_eleve_id is null then public.current_eleve_id() else p_eleve_id end;
begin
    if p_eleve_id is not null and not public.is_parent_of_student(p_eleve_id) then
        raise exception 'Aucun lien Parent-eleve actif.' using errcode = 'PT403', detail = 'parent_link_required';
    end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object('id', z.id, 'matiere', z.matiere, 'titre', z.titre, 'publie_le', z.publie_le,
                   'nb_questions', (select count(*) from public.quiz_classe_question x where x.quiz_id = z.id),
                   'bonnes', z.bonnes) order by z.bonnes is not null, z.publie_le desc, z.id)
          from (select q.*, m.nom::text as matiere, c.bonnes
                  from public.classes_actives_eleve(v_eleve) a
                  join public.quiz_classe q on q.classe_id = a.classe_id and q.publie_le is not null
                  join public.matiere m on m.id = q.matiere_id
                  left join public.quiz_classe_copie c on c.quiz_id = q.id and c.eleve_id = v_eleve
                 order by c.bonnes is not null, q.publie_le desc, q.id limit 30) z), '[]');
end;
$$;

-- Avant de répondre : sans les bonnes réponses. Après : la copie corrigée.
create or replace function public.ouvrir_quiz_classe(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
    v public.quiz_classe%rowtype;
    v_bonnes smallint;
begin
    select q.* into v from public.quiz_classe q
      join public.classes_actives_eleve(v_eleve) a on a.classe_id = q.classe_id
     where q.id = p_quiz_id and q.publie_le is not null;
    if not found then
        raise exception 'Quiz introuvable.' using errcode = 'PT404', detail = 'quiz_introuvable';
    end if;
    select c.bonnes into v_bonnes from public.quiz_classe_copie c where c.quiz_id = v.id and c.eleve_id = v_eleve;
    return jsonb_build_object(
        'id', v.id, 'titre', v.titre, 'bonnes', v_bonnes,
        'matiere', (select m.nom from public.matiere m where m.id = v.matiere_id),
        'questions', (
            select jsonb_agg(jsonb_build_object('id', x.id, 'enonce', x.enonce, 'choix', x.choix)
                       || case when v_bonnes is null then '{}' else jsonb_build_object(
                              'bonne', x.bonne, 'explication', x.explication, 'reponse', r.choix) end order by x.ordre)
              from public.quiz_classe_question x
              left join public.quiz_classe_reponse r on r.question_id = x.id and r.eleve_id = v_eleve
             where x.quiz_id = v.id));
end;
$$;

-- p_reponses : [{"question_id", "choix"}]. Une seule fois ; une question oubliée est comptée fausse.
create or replace function public.rendre_quiz_classe(p_quiz_id uuid, p_reponses jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
begin
    if v_eleve is null or not exists (
        select 1 from public.quiz_classe q join public.classes_actives_eleve(v_eleve) a on a.classe_id = q.classe_id
         where q.id = p_quiz_id and q.publie_le is not null) then
        raise exception 'Quiz introuvable.' using errcode = 'PT404', detail = 'quiz_introuvable';
    end if;
    if jsonb_typeof(p_reponses) is distinct from 'array' or jsonb_array_length(p_reponses) > 20
       or exists (select 1 from jsonb_to_recordset(p_reponses) as r (question_id uuid, choix integer)
                    left join public.quiz_classe_question x on x.id = r.question_id and x.quiz_id = p_quiz_id
                   where x.id is null or r.choix is null or r.choix not between 1 and cardinality(x.choix))
       or (select count(*) <> count(distinct r.question_id)
             from jsonb_to_recordset(p_reponses) as r (question_id uuid)) then
        raise exception 'Réponses invalides.' using errcode = 'PT422', detail = 'reponses_invalides';
    end if;
    insert into public.quiz_classe_copie (quiz_id, eleve_id, bonnes)
    select p_quiz_id, v_eleve, count(*)
      from jsonb_to_recordset(p_reponses) as r (question_id uuid, choix integer)
      join public.quiz_classe_question x on x.id = r.question_id and x.bonne = r.choix
    on conflict do nothing;
    if not found then
        raise exception 'Quiz déjà rendu.' using errcode = 'PT409', detail = 'quiz_deja_rendu';
    end if;
    insert into public.quiz_classe_reponse (question_id, quiz_id, eleve_id, choix)
    select x.id, p_quiz_id, v_eleve, r.choix
      from public.quiz_classe_question x
      left join jsonb_to_recordset(p_reponses) as r (question_id uuid, choix smallint) on r.question_id = x.id
     where x.quiz_id = p_quiz_id;
    return public.ouvrir_quiz_classe(p_quiz_id);
end;
$$;

-- 5. Fil de nouveautés : 0048, plus les quiz envoyés -------------------------------------------------------
create or replace function public.mes_nouveautes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleves uuid[];
    v_depuis constant timestamptz := now() - interval '60 days';
begin
    if auth.uid() is null then
        raise exception 'Connexion requise.' using errcode = 'PT401', detail = 'connexion_requise';
    end if;
    -- L'élève lui-même, ou les enfants dont le lien est actif.
    select coalesce(array_agg(x.id), '{}') into v_eleves
      from (select public.current_eleve_id() as id
             union
            select p.eleve_id from public.parent p
             where p.utilisateur_id = auth.uid() and p.statut = 'actif'
               and public.current_user_role() = 'parent') x
     where x.id is not null;

    return jsonb_build_object(
        'lu_le', (select n.lu_le from public.nouveaute_lue n where n.utilisateur_id = auth.uid()),
        'maintenant', now(),
        'nouveautes', coalesce((
            with inscriptions as (
                select i.id, l.eleve_id, u.prenom::text as prenom
                  from public.liaison_eleve_etablissement l
                  join public.inscription_eleve_classe i on i.liaison_id = l.id
                  join public.eleve e on e.id = l.eleve_id
                  join public.utilisateur u on u.id = e.utilisateur_id
                 where l.eleve_id = any (v_eleves)
            ),
            elements as (
                select 'note' as type, i.eleve_id, i.prenom, greatest(v.publiee_le, c.saisie_le) as le,
                       jsonb_build_object('matiere', m.nom, 'evaluation', v.type, 'titre', v.titre,
                           'statut', n.statut, 'valeur', n.valeur, 'bareme', v.bareme,
                           'corrigee', coalesce(c.corrigee, false)) as detail
                  from inscriptions i
                  join public.evaluation_note n on n.inscription_id = i.id
                  join public.evaluation v on v.id = n.evaluation_id and v.publiee_le is not null
                  join public.matiere m on m.id = v.matiere_id
                  left join lateral (
                      -- Première note d'un élève arrivé après la publication : nouvelle, pas corrigée.
                      select max(j.created_at) as saisie_le,
                             bool_or(j.avant is not null and j.created_at > v.publiee_le) as corrigee
                        from public.journal_note j
                       where j.evaluation_id = v.id and j.inscription_id = i.id and j.action = 'note') c on true
                union all
                -- Une ligne par jour, même si l'élève a manqué plusieurs cours.
                select 'absence', i.eleve_id, i.prenom, max(x.created_at),
                       jsonb_build_object('jour', a.jour, 'justifie', bool_and(x.justifie),
                           'absences', count(*) filter (where x.statut = 'absent'),
                           'retards', count(*) filter (where x.statut = 'retard'),
                           'matieres', jsonb_agg(m.nom order by a.heure_debut, m.nom))
                  from inscriptions i
                  join public.appel_absence x on x.inscription_id = i.id
                  join public.appel a on a.id = x.appel_id
                  join public.matiere m on m.id = a.matiere_id
                 group by i.eleve_id, i.prenom, a.jour
                union all
                select 'bulletin', i.eleve_id, i.prenom, p.publie_le,
                       jsonb_build_object('periode', b.contenu->'periode'->>'nom', 'moyenne', b.contenu->'moyenne',
                           'rang', b.contenu->'rang', 'ex_aequo', b.contenu->'ex_aequo')
                  from inscriptions i
                  join public.bulletin b on b.inscription_id = i.id
                  join public.bulletin_periode p on p.trimestre_id = b.trimestre_id and p.publie_le is not null
                union all
                select 'travail', x.id, u.prenom::text, t.travail_le,
                       jsonb_build_object('matiere', m.nom, 'travail', t.travail, 'a_rendre_le', t.a_rendre_le)
                  from unnest(v_eleves) x (id)
                  join public.eleve e on e.id = x.id
                  join public.utilisateur u on u.id = e.utilisateur_id
                 cross join lateral public.classes_actives_eleve(x.id) ca
                  join public.cahier_texte t on t.classe_id = ca.classe_id and t.travail is not null
                  join public.matiere m on m.id = t.matiere_id
                union all
                select 'quiz', x.id, u.prenom::text, q.publie_le,
                       jsonb_build_object('matiere', m.nom, 'titre', q.titre)
                  from unnest(v_eleves) x (id)
                  join public.eleve e on e.id = x.id
                  join public.utilisateur u on u.id = e.utilisateur_id
                 cross join lateral public.classes_actives_eleve(x.id) ca
                  join public.quiz_classe q on q.classe_id = ca.classe_id and q.publie_le is not null
                  join public.matiere m on m.id = q.matiere_id
                union all
                -- Une seule fois, même si plusieurs enfants sont concernés.
                select 'annonce', (array_agg(x.id order by x.id))[1], null, a.created_at,
                       jsonb_build_object('titre', a.titre, 'message', a.message, 'etablissement', et.nom)
                  from unnest(v_eleves) x (id)
                 cross join lateral public.classes_actives_eleve(x.id) ca
                  join public.classe c on c.id = ca.classe_id
                  join public.etablissement et on et.id = c.etablissement_id
                  join public.annonce a on a.etablissement_id = c.etablissement_id
                   and (a.classe_id is null or a.classe_id = c.id) and (a.niveau is null or a.niveau = c.niveau)
                 group by a.id, et.nom
            )
            select jsonb_agg(jsonb_build_object('type', z.type, 'eleve_id', z.eleve_id, 'prenom', z.prenom, 'le', z.le)
                       || z.detail order by z.le desc, z.type, z.detail::text)
              from (select e.* from elements e where e.le >= v_depuis
                     order by e.le desc, e.type, e.detail::text limit 40) z), '[]'));
end;
$$;

do $$
declare
    f text;
begin
    foreach f in array array[
        'eleves_a_surveiller(uuid, uuid)', 'reserver_ia_professeur(uuid, uuid, integer)', 'annuler_ia_professeur()',
        'lister_quiz_classe(uuid)', 'lire_quiz_classe(uuid)', 'enregistrer_quiz_classe(uuid, uuid, uuid, text, jsonb)',
        'publier_quiz_classe(uuid)', 'supprimer_quiz_classe(uuid)', 'mes_quiz_classe(uuid)', 'ouvrir_quiz_classe(uuid)',
        'rendre_quiz_classe(uuid, jsonb)', 'mes_nouveautes()']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;

commit;
