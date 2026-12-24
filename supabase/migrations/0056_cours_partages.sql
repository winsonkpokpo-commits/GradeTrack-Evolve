-- =============================================================================
-- 0056 — Cours partagés par le professeur
--
-- Un texte de cours partagé avec la classe (document_classe, 0048) peut être préparé par
-- l'IA une seule fois : résumé, points clés, mots, fiches et quiz. Le professeur relit et
-- corrige, puis envoie. L'élève l'ajoute à son carnet d'un geste : c'est une copie, sans IA
-- et sans quota, qu'il garde même si le professeur retire le document.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Le cours préparé ----------------------------------------------------------------------------
-- « passage » dans les listes : numéro du passage du cours, à partir de 1, ou null.
create table if not exists public.cours_classe (
    document_id uuid primary key references public.document_classe (id) on delete cascade,
    passages text[] not null check (cardinality(passages) between 1 and 200),
    resume text not null check (char_length(btrim(resume)) between 1 and 2000),
    points jsonb not null default '[]'::jsonb,
    termes jsonb not null default '[]'::jsonb,
    questions jsonb not null default '[]'::jsonb,
    fiches jsonb not null default '[]'::jsonb,
    quiz jsonb not null default '[]'::jsonb,
    -- null : pas encore relu, invisible pour les élèves.
    publie_le timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint cours_classe_listes check (
        jsonb_typeof(points) = 'array' and jsonb_typeof(termes) = 'array' and jsonb_typeof(questions) = 'array'
        and jsonb_typeof(fiches) = 'array' and jsonb_typeof(quiz) = 'array'
    ),
    constraint cours_classe_taille check (
        octet_length(points::text) + octet_length(termes::text) + octet_length(questions::text) <= 30000
        and octet_length(fiches::text) + octet_length(quiz::text) <= 60000
    )
);
comment on table public.cours_classe is
    'Resume, fiches et quiz d''un cours partage, prepares par l''IA et relus par le professeur.';

-- Qui l'a déjà dans son carnet. Supprimer la source permet de le reprendre.
create table if not exists public.cours_recupere (
    document_id uuid not null references public.document_classe (id) on delete cascade,
    eleve_id uuid not null,
    source_id uuid not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (document_id, eleve_id),
    constraint cours_recupere_source_fkey foreign key (source_id, eleve_id)
        references public.carnet_source (id, eleve_id) on delete cascade
);
comment on table public.cours_recupere is 'Cours partages deja copies dans le carnet d''un eleve.';
create index if not exists cours_recupere_source_idx on public.cours_recupere (source_id, eleve_id);

drop trigger if exists trg_cours_classe_updated_at on public.cours_classe;
create trigger trg_cours_classe_updated_at before update on public.cours_classe
    for each row execute function public.set_updated_at();
drop trigger if exists trg_cours_recupere_updated_at on public.cours_recupere;
create trigger trg_cours_recupere_updated_at before update on public.cours_recupere
    for each row execute function public.set_updated_at();

alter table public.cours_classe enable row level security;
alter table public.cours_recupere enable row level security;
revoke all on table public.cours_classe, public.cours_recupere from public, anon, authenticated;

create or replace function public.resume_cours_classe(k public.cours_classe)
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select jsonb_build_object('nb_points', jsonb_array_length(k.points), 'nb_fiches', jsonb_array_length(k.fiches),
                              'nb_questions', jsonb_array_length(k.quiz));
$$;
revoke all on function public.resume_cours_classe(public.cours_classe) from public, anon, authenticated;

-- 2. Côté professeur ------------------------------------------------------------------------------
create or replace function public.lire_cours_classe(p_document_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v public.document_classe%rowtype;
begin
    select d.* into v from public.document_classe d where d.id = p_document_id;
    if not found or auth.uid() is null
       or not (public.est_vie_scolaire(v.classe_id) or public.can_manage_class(v.classe_id)) then
        raise exception 'Document introuvable.' using errcode = 'PT404', detail = 'document_introuvable';
    end if;
    return jsonb_build_object(
        'document_id', v.id, 'classe_id', v.classe_id, 'matiere_id', v.matiere_id,
        'matiere', (select m.nom from public.matiere m where m.id = v.matiere_id),
        'titre', v.titre, 'contenu', v.contenu,
        'modifiable', public.peut_noter_matiere(v.classe_id, v.matiere_id)
                      and not exists (select 1 from public.classe c where c.id = v.classe_id and c.annee_close),
        'publie_le', (select k.publie_le from public.cours_classe k where k.document_id = v.id),
        'cours', (select jsonb_build_object('resume', k.resume, 'points', k.points, 'termes', k.termes,
                         'questions', k.questions, 'fiches', k.fiches, 'quiz', k.quiz)
                    from public.cours_classe k where k.document_id = v.id));
end;
$$;

-- p_passages : nouvelle préparation, à relire avant d'être vue. null : correction du professeur.
create or replace function public.enregistrer_cours_classe(p_document_id uuid, p_cours jsonb, p_passages text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.document_classe%rowtype;
begin
    select d.* into v from public.document_classe d where d.id = p_document_id;
    if not found then
        raise exception 'Document introuvable.' using errcode = 'PT404', detail = 'document_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    if v.contenu is null then
        raise exception 'Un lien n''a pas de texte.' using errcode = 'PT422', detail = 'cours_sans_texte';
    end if;
    if p_passages is null then
        update public.cours_classe k
           set resume = p_cours->>'resume', points = p_cours->'points', termes = p_cours->'termes',
               questions = p_cours->'questions', fiches = p_cours->'fiches', quiz = p_cours->'quiz'
         where k.document_id = v.id;
        if not found then
            raise exception 'Cours non préparé.' using errcode = 'PT409', detail = 'cours_non_prepare';
        end if;
    else
        insert into public.cours_classe as k (document_id, passages, resume, points, termes, questions, fiches, quiz)
        values (v.id, p_passages, p_cours->>'resume', p_cours->'points', p_cours->'termes', p_cours->'questions',
                p_cours->'fiches', p_cours->'quiz')
        on conflict (document_id) do update
           set passages = excluded.passages, resume = excluded.resume, points = excluded.points,
               termes = excluded.termes, questions = excluded.questions, fiches = excluded.fiches,
               quiz = excluded.quiz, publie_le = null;
    end if;
exception
    when check_violation or not_null_violation then
        raise exception 'Cours invalide.' using errcode = 'PT422', detail = 'cours_invalide';
end;
$$;

create or replace function public.publier_cours_classe(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.document_classe%rowtype;
begin
    select d.* into v from public.document_classe d where d.id = p_document_id;
    if not found then
        raise exception 'Document introuvable.' using errcode = 'PT404', detail = 'document_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    update public.cours_classe k set publie_le = coalesce(k.publie_le, now()) where k.document_id = v.id;
    if not found then
        raise exception 'Cours non préparé.' using errcode = 'PT409', detail = 'cours_non_prepare';
    end if;
end;
$$;

-- 3. Côté élève -----------------------------------------------------------------------------------
-- Copie le cours dans le carnet de sa matière, créé au besoin. Une seule fois.
create or replace function public.recuperer_cours_classe(p_document_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
    k public.cours_classe%rowtype;
    v record;
    v_carnet uuid;
    v_source uuid;
begin
    if v_eleve is null then
        raise exception 'Réservé aux élèves.' using errcode = 'PT403', detail = 'eleve_seulement';
    end if;
    -- Deux appuis de suite ne font pas deux copies.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_eleve::text || p_document_id::text, 0));
    select d.titre, m.id as matiere_id, m.nom::text as matiere, m.eleve_id into v
      from public.document_classe d join public.matiere m on m.id = d.matiere_id
     where d.id = p_document_id and d.classe_id in (select a.classe_id from public.classes_actives_eleve(v_eleve) a);
    if found then
        select c.* into k from public.cours_classe c where c.document_id = p_document_id and c.publie_le is not null;
    end if;
    if k.document_id is null then
        raise exception 'Cours introuvable.' using errcode = 'PT404', detail = 'document_introuvable';
    end if;
    select s.carnet_id into v_carnet from public.cours_recupere r
      join public.carnet_source s on s.id = r.source_id
     where r.document_id = p_document_id and r.eleve_id = v_eleve;
    if found then
        return v_carnet;
    end if;

    select c.id into v_carnet from public.carnet c
     where c.eleve_id = v_eleve and lower(btrim(c.titre)) = lower(btrim(v.matiere))
     order by c.created_at, c.id limit 1;
    if not found then
        insert into public.carnet (eleve_id, titre, matiere_id)
        values (v_eleve, left(btrim(v.matiere), 120), case when v.eleve_id is null then v.matiere_id end)
        returning id into v_carnet;
    end if;
    v_source := public.ajouter_source_carnet(v_carnet, 'texte', v.titre, null, k.passages);

    insert into public.carnet_guide (source_id, eleve_id, resume, points, termes, questions)
    values (v_source, v_eleve, k.resume,
        (select coalesce(jsonb_agg(jsonb_build_object('texte', x.e->>'texte', 'passage_id', p.id) order by x.n), '[]')
           from jsonb_array_elements(k.points) with ordinality x (e, n)
           left join public.carnet_passage p on p.source_id = v_source and p.ordre = (x.e->>'passage')::integer),
        (select coalesce(jsonb_agg(jsonb_build_object('terme', x.e->>'terme', 'definition', x.e->>'definition',
                    'passage_id', p.id) order by x.n), '[]')
           from jsonb_array_elements(k.termes) with ordinality x (e, n)
           left join public.carnet_passage p on p.source_id = v_source and p.ordre = (x.e->>'passage')::integer),
        k.questions);

    -- Repris après avoir supprimé la source : les fiches et questions restées ne sont pas doublées.
    insert into public.fiche (carnet_id, eleve_id, recto, verso, passage_id, origine)
    select v_carnet, v_eleve, x.e->>'recto', x.e->>'verso', p.id, 'ia'
      from jsonb_array_elements(k.fiches) with ordinality x (e, n)
      left join public.carnet_passage p on p.source_id = v_source and p.ordre = (x.e->>'passage')::integer
     where not exists (select 1 from public.fiche f where f.carnet_id = v_carnet and f.recto = x.e->>'recto')
     order by x.n;
    insert into public.question_quiz (carnet_id, eleve_id, type, enonce, choix, reponses_acceptees, explication, passage_id, origine)
    select v_carnet, v_eleve, x.e->>'type', x.e->>'enonce',
           array(select c.t from jsonb_array_elements_text(x.e->'choix') with ordinality c (t, n) order by c.n),
           array(select c.t from jsonb_array_elements_text(x.e->'reponses_acceptees') with ordinality c (t, n) order by c.n),
           x.e->>'explication', p.id, 'ia'
      from jsonb_array_elements(k.quiz) with ordinality x (e, n)
      left join public.carnet_passage p on p.source_id = v_source and p.ordre = (x.e->>'passage')::integer
     where not exists (select 1 from public.question_quiz q where q.carnet_id = v_carnet and q.enonce = x.e->>'enonce')
     order by x.n;

    insert into public.cours_recupere (document_id, eleve_id, source_id) values (p_document_id, v_eleve, v_source);
    return v_carnet;
end;
$$;

-- 4. Cahiers (0048) et fil de nouveautés (0049), avec les cours préparés --------------------------
create or replace function public.lire_cahier(p_classe_id uuid)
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
    return jsonb_build_object(
        'matieres', coalesce((
            select jsonb_agg(jsonb_build_object('matiere_id', m.id, 'nom', m.nom) order by m.nom)
              from public.professeur_matiere pm join public.matiere m on m.id = pm.matiere_id
             where pm.classe_id = p_classe_id and m.code is distinct from 'CON'
               and public.peut_noter_matiere(p_classe_id, m.id)
               and not exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close)), '[]'),
        'seances', coalesce((
            select jsonb_agg(jsonb_build_object('id', z.id, 'matiere_id', z.matiere_id, 'matiere', z.matiere,
                       'jour', z.jour, 'contenu', z.contenu, 'travail', z.travail, 'a_rendre_le', z.a_rendre_le,
                       'modifiable', public.peut_noter_matiere(p_classe_id, z.matiere_id))
                       order by z.jour desc, z.matiere)
              from (select t.*, m.nom::text as matiere
                      from public.cahier_texte t join public.matiere m on m.id = t.matiere_id
                     where t.classe_id = p_classe_id order by t.jour desc, m.nom limit 200) z), '[]'),
        'documents', coalesce((
            select jsonb_agg(jsonb_build_object('id', z.id, 'matiere_id', z.matiere_id, 'matiere', z.matiere,
                       'titre', z.titre, 'url', z.url, 'contenu', z.contenu, 'le', z.created_at,
                       'cours', (select public.resume_cours_classe(k) || jsonb_build_object('publie_le', k.publie_le,
                                     'nb_eleves', (select count(*) from public.cours_recupere r where r.document_id = k.document_id))
                                   from public.cours_classe k where k.document_id = z.id),
                       'modifiable', public.peut_noter_matiere(p_classe_id, z.matiere_id))
                       order by z.created_at desc, z.id)
              from (select d.*, m.nom::text as matiere
                      from public.document_classe d join public.matiere m on m.id = d.matiere_id
                     where d.classe_id = p_classe_id order by d.created_at desc, d.id limit 100) z), '[]'));
end;
$$;

create or replace function public.mon_cahier(p_eleve_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := case when p_eleve_id is null then public.current_eleve_id() else p_eleve_id end;
    v_classes uuid[];
begin
    if p_eleve_id is not null and not public.is_parent_of_student(p_eleve_id) then
        raise exception 'Aucun lien Parent-eleve actif.' using errcode = 'PT403', detail = 'parent_link_required';
    end if;
    select coalesce(array_agg(a.classe_id), '{}') into v_classes from public.classes_actives_eleve(v_eleve) a;
    return jsonb_build_object(
        -- À venir, et en retard de 7 jours au plus.
        'travaux', coalesce((
            select jsonb_agg(jsonb_build_object('id', t.id, 'matiere', m.nom, 'travail', t.travail,
                       'a_rendre_le', t.a_rendre_le, 'donne_le', t.jour, 'fait', f.cahier_id is not null)
                       order by t.a_rendre_le, m.nom, t.id)
              from public.cahier_texte t
              join public.matiere m on m.id = t.matiere_id
              left join public.travail_fait f on f.cahier_id = t.id and f.eleve_id = v_eleve
             where t.classe_id = any (v_classes) and t.a_rendre_le >= public.aujourdhui_ecole() - 7), '[]'),
        'seances', coalesce((
            select jsonb_agg(jsonb_build_object('id', t.id, 'matiere', m.nom, 'jour', t.jour, 'contenu', t.contenu)
                       order by t.jour desc, m.nom)
              from public.cahier_texte t join public.matiere m on m.id = t.matiere_id
             where t.classe_id = any (v_classes) and t.contenu is not null
               and t.jour between public.aujourdhui_ecole() - 30 and public.aujourdhui_ecole()), '[]'),
        'documents', coalesce((
            select jsonb_agg(jsonb_build_object('id', d.id, 'matiere_id', m.id, 'matiere', m.nom, 'titre', d.titre,
                       'url', d.url, 'contenu', d.contenu, 'le', d.created_at,
                       -- Seulement ce que le professeur a relu et envoyé. Le carnet reste privé : pas pour le parent.
                       'cours', (select public.resume_cours_classe(k) || jsonb_build_object('carnet_id',
                                     (select s.carnet_id from public.cours_recupere r
                                        join public.carnet_source s on s.id = r.source_id
                                       where r.document_id = k.document_id and r.eleve_id = v_eleve
                                         and p_eleve_id is null))
                                   from public.cours_classe k
                                  where k.document_id = d.id and k.publie_le is not null)) order by d.created_at desc, d.id)
              from public.document_classe d join public.matiere m on m.id = d.matiere_id
             where d.classe_id = any (v_classes)), '[]'));
end;
$$;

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
                select 'cours', x.id, u.prenom::text, k.publie_le,
                       jsonb_build_object('matiere', m.nom, 'titre', d.titre)
                  from unnest(v_eleves) x (id)
                  join public.eleve e on e.id = x.id
                  join public.utilisateur u on u.id = e.utilisateur_id
                 cross join lateral public.classes_actives_eleve(x.id) ca
                  join public.document_classe d on d.classe_id = ca.classe_id
                  join public.cours_classe k on k.document_id = d.id and k.publie_le is not null
                  join public.matiere m on m.id = d.matiere_id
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
        'lire_cours_classe(uuid)', 'enregistrer_cours_classe(uuid, jsonb, text[])', 'publier_cours_classe(uuid)',
        'recuperer_cours_classe(uuid)', 'lire_cahier(uuid)', 'mon_cahier(uuid)', 'mes_nouveautes()']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;

commit;
