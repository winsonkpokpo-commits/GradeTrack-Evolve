-- =============================================================================
-- 0045 — Bulletins et conseil de classe (E3)
--
-- 1. La conduite (code CON) n'a qu'une note : elle ne réclame plus interrogation,
--    devoir et composition. Seule la fonction moyennes_officielles change.
-- 2. Appréciations par matière (professeur de la matière) ; conseil de classe :
--    appréciation générale, distinction, sanction, absences, décision de fin
--    d'année (professeur principal ou direction).
-- 3. Clôture (directeur ou censeur), refusée tant qu'une matière est incomplète :
--    les bulletins sont figés, les notes et le référentiel verrouillés.
--    Réouverture avec motif, tracée ; elle retire les bulletins aux familles.
-- 4. Publication : l'élève et ses parents liés lisent le bulletin figé.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Moyennes : même règle que 0044, plus la note unique de conduite -----------------
create or replace function public.moyennes_officielles(p_classes uuid[])
returns table (
    classe_id uuid,
    rang integer,
    inscription_id uuid,
    eleve_id uuid,
    matiere_id uuid,
    coefficient numeric,
    interrogations numeric,
    devoirs numeric[],
    composition numeric,
    manque text[],
    saisies_manquantes integer,
    etat text,
    moyenne numeric,
    place integer,
    ex_aequo boolean
)
language sql
stable
security definer
set search_path = ''
-- Les tailles des étapes sont mal estimées : sans ceci, les jointures se font ligne par
-- ligne et une classe de 50 élèves prend plusieurs secondes.
set enable_nestloop = off
as $$
    with classes as (
        select c.id, case when e.calendrier = 'semestre' then 2 else 3 end as attendu
          from public.classe c
          join public.etablissement e on e.id = c.etablissement_id
         where c.id = any (p_classes)
    ),
    periodes as (
        select x.id, x.classe_id, x.rang
          from (
            select t.id, t.classe_id, c.attendu,
                   coalesce(p.rang::integer, (row_number() over (
                       partition by t.classe_id order by t.date_debut nulls last, t.created_at, t.id
                   ))::integer) as rang
              from public.trimestre t
              join classes c on c.id = t.classe_id
              left join public.annee_periode p on p.id = t.annee_periode_id
          ) x
         where x.rang <= x.attendu
    ),
    referentiel as (
        select distinct on (m.classe_id, m.matiere_id) m.classe_id, m.matiere_id, m.coefficient
          from public.maquette_pedagogique m
          join classes c on c.id = m.classe_id
         where m.matiere_id is not null
         order by m.classe_id, m.matiere_id, m.created_at desc
    ),
    eleves as materialized (
        select c.id as classe_id, e.inscription_id, e.eleve_id
          from classes c cross join lateral public.eleves_de_classe(c.id) e
    ),
    evaluations as (
        select v.id, v.classe_id, p.rang, v.matiere_id, v.type, v.bareme, v.date_evaluation
          from public.evaluation v
          join periodes p on p.id = v.trimestre_id
         where v.publiee_le is not null
    ),
    -- Ce que le professeur n'a pas encore fait passer à la classe.
    manques as (
        select p.classe_id, p.rang, r.matiere_id,
               case when mt.code = 'CON' then
                   case when f.types is null then array['note'] else '{}'::text[] end
               else array(select t.type
                       from unnest(array['interrogation', 'devoir', 'composition']) with ordinality t (type, n)
                      where t.type <> all (coalesce(f.types, '{}'))
                      order by t.n) end as manque
          from (select distinct x.classe_id, x.rang from periodes x) p
          join referentiel r on r.classe_id = p.classe_id
          join public.matiere mt on mt.id = r.matiere_id
          left join (
              select v.classe_id, v.rang, v.matiere_id, array_agg(distinct v.type) as types
                from evaluations v
               group by 1, 2, 3
          ) f on f.classe_id = p.classe_id and f.rang = p.rang and f.matiere_id = r.matiere_id
    ),
    saisies as (
        select e.inscription_id, v.rang, v.matiere_id, v.type, v.id, v.date_evaluation, n.statut,
               case n.statut when 'note' then n.valeur * 20 / v.bareme when 'absent' then 0 end as sur20
          from evaluations v
          join eleves e on e.classe_id = v.classe_id
          left join public.evaluation_note n
            on n.evaluation_id = v.id and n.inscription_id = e.inscription_id
    ),
    composantes as (
        select s.inscription_id, s.rang, s.matiere_id,
               avg(s.sur20) filter (where s.type = 'interrogation') as interrogations,
               coalesce(array_agg(s.sur20 order by s.date_evaluation, s.id)
                   filter (where s.type = 'devoir' and s.sur20 is not null), '{}') as devoirs,
               avg(s.sur20) filter (where s.type = 'composition') as composition,
               (count(*) filter (where s.statut is null))::integer as saisies_manquantes
          from saisies s
         group by 1, 2, 3
    ),
    termes as (
        select m.classe_id, m.rang, e.inscription_id, e.eleve_id, m.matiere_id, r.coefficient,
               c.interrogations, coalesce(c.devoirs, '{}') as devoirs, c.composition, m.manque,
               coalesce(c.saisies_manquantes, 0) as saisies_manquantes,
               num_nonnulls(c.interrogations, c.composition) + coalesce(cardinality(c.devoirs), 0) as nb,
               coalesce(c.interrogations, 0) + coalesce(c.composition, 0)
                   + coalesce((select sum(d) from unnest(c.devoirs) d), 0) as total
          from manques m
          join referentiel r on r.classe_id = m.classe_id and r.matiere_id = m.matiere_id
          join eleves e on e.classe_id = m.classe_id
          left join composantes c
            on c.inscription_id = e.inscription_id and c.rang = m.rang and c.matiere_id = m.matiere_id
    ),
    matieres as (
        select t.*,
               case when cardinality(t.manque) > 0 or t.saisies_manquantes > 0 then 'incomplete'
                    when t.nb = 0 then 'dispense'
                    else 'complete' end as etat
          from termes t
    ),
    par_periode as (
        select m.classe_id, m.rang, m.inscription_id, m.eleve_id, m.matiere_id, m.coefficient,
               m.interrogations, m.devoirs, m.composition, m.manque, m.saisies_manquantes, m.etat,
               case when m.etat = 'complete' then m.total / m.nb end as moyenne
          from matieres m
        union all
        select g.classe_id, g.rang, g.inscription_id, g.eleve_id, null, g.coefficient,
               null, null, null, null, g.saisies_manquantes,
               case when g.incompletes = 0 then case when g.coefficient is null then 'dispense' else 'complete' end
                    when g.coefficient is null then 'incomplete'
                    else 'provisoire' end,
               g.total / g.coefficient
          from (
            select m.classe_id, m.rang, m.inscription_id, m.eleve_id,
                   sum(m.coefficient) filter (where m.etat = 'complete') as coefficient,
                   sum(m.coefficient * m.total / nullif(m.nb, 0)) filter (where m.etat = 'complete') as total,
                   count(*) filter (where m.etat = 'incomplete') as incompletes,
                   sum(m.saisies_manquantes)::integer as saisies_manquantes
              from matieres m
             group by 1, 2, 3, 4
          ) g
    ),
    -- Même règle pour chaque matière et pour la moyenne générale.
    annee as (
        select p.classe_id, p.inscription_id, p.eleve_id, p.matiere_id,
               max(p.coefficient) as coefficient,
               sum(p.saisies_manquantes)::integer as saisies_manquantes,
               sum(p.moyenne * w.poids) / sum(w.poids) filter (where p.moyenne is not null) as moyenne,
               count(*) filter (where p.etat in ('complete', 'dispense')) = c.attendu as finie
          from par_periode p
          join classes c on c.id = p.classe_id
         cross join lateral (
             select case when c.attendu = 2 and p.rang = 2 then 2 else 1 end as poids) w
         group by p.classe_id, p.inscription_id, p.eleve_id, p.matiere_id, c.attendu
    ),
    toutes as (
        select * from par_periode
        union all
        select a.classe_id, 0, a.inscription_id, a.eleve_id, a.matiere_id, a.coefficient,
               null, null, null, null, a.saisies_manquantes,
               case when a.moyenne is null then case when a.finie then 'dispense' else 'incomplete' end
                    when a.finie then 'complete'
                    else 'provisoire' end,
               a.moyenne
          from annee a
    )
    select t.*,
           case when t.moyenne is not null then (rank() over (
               partition by t.classe_id, t.rang, t.matiere_id
               order by round(t.moyenne, 2) desc nulls last))::integer end,
           t.moyenne is not null and count(*) over (
               partition by t.classe_id, t.rang, t.matiere_id, round(t.moyenne, 2)) > 1
      from toutes t;
$$;
revoke all on function public.moyennes_officielles(uuid[]) from public, anon, authenticated;


-- 2. Tables ---------------------------------------------------------------------------
alter table public.etablissement
    add column if not exists entete_bulletin text,
    add column if not exists seuil_tableau_honneur numeric(4, 2) not null default 12,
    add column if not exists seuil_encouragements numeric(4, 2) not null default 13,
    add column if not exists seuil_felicitations numeric(4, 2) not null default 14,
    add column if not exists seuil_passage numeric(4, 2) not null default 10;

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'etablissement_reglages_bulletin'
                      and conrelid = 'public.etablissement'::regclass) then
        alter table public.etablissement add constraint etablissement_reglages_bulletin check (
            char_length(coalesce(entete_bulletin, '')) <= 300
            and seuil_tableau_honneur between 0 and seuil_encouragements
            and seuil_felicitations between seuil_encouragements and 20
            and seuil_passage between 0 and 20);
    end if;
end;
$$;

create table if not exists public.bulletin_periode (
    trimestre_id uuid primary key references public.trimestre (id) on delete cascade,
    clos_le timestamptz,
    publie_le timestamptz,
    constraint bulletin_periode_publiee_close check (publie_le is null or clos_le is not null)
);
comment on table public.bulletin_periode is 'Période d''une classe déjà close au moins une fois ; clos_le null : rouverte.';

create table if not exists public.bulletin_appreciation (
    trimestre_id uuid not null references public.trimestre (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    inscription_id uuid not null references public.inscription_eleve_classe (id) on delete cascade,
    texte text not null check (char_length(texte) between 1 and 200),
    auteur_id uuid references public.utilisateur (id) on delete set null,
    primary key (trimestre_id, matiere_id, inscription_id)
);
create index if not exists bulletin_appreciation_inscription_idx on public.bulletin_appreciation (inscription_id);

create table if not exists public.bulletin_conseil (
    trimestre_id uuid not null references public.trimestre (id) on delete cascade,
    inscription_id uuid not null references public.inscription_eleve_classe (id) on delete cascade,
    appreciation text check (char_length(appreciation) between 1 and 400),
    -- null : proposée d'après la moyenne ; aucune : retirée par le conseil.
    distinction text check (distinction in ('aucune', 'tableau_honneur', 'encouragements', 'felicitations')),
    sanction text check (sanction in ('avertissement_travail', 'avertissement_conduite', 'blame')),
    decision text check (decision in ('passe', 'redouble', 'exclu')),
    heures_absence integer check (heures_absence between 0 and 999),
    auteur_id uuid references public.utilisateur (id) on delete set null,
    primary key (trimestre_id, inscription_id)
);
create index if not exists bulletin_conseil_inscription_idx on public.bulletin_conseil (inscription_id);

create table if not exists public.bulletin (
    id uuid primary key default gen_random_uuid(),
    trimestre_id uuid not null references public.trimestre (id) on delete cascade,
    inscription_id uuid not null references public.inscription_eleve_classe (id) on delete cascade,
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    contenu jsonb not null,
    created_at timestamptz not null default now(),
    constraint bulletin_unique unique (trimestre_id, inscription_id)
);
create index if not exists bulletin_inscription_idx on public.bulletin (inscription_id);
create index if not exists bulletin_eleve_idx on public.bulletin (eleve_id);

create table if not exists public.journal_bulletin (
    id bigint generated always as identity primary key,
    trimestre_id uuid not null references public.trimestre (id) on delete cascade,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    action text not null check (action in ('cloture', 'reouverture', 'publication', 'retrait')),
    motif text,
    created_at timestamptz not null default now()
);
create index if not exists journal_bulletin_trimestre_idx on public.journal_bulletin (trimestre_id, id desc);

alter table public.bulletin_periode enable row level security;
alter table public.bulletin_appreciation enable row level security;
alter table public.bulletin_conseil enable row level security;
alter table public.bulletin enable row level security;
alter table public.journal_bulletin enable row level security;
revoke all on table public.bulletin_periode, public.bulletin_appreciation, public.bulletin_conseil,
    public.bulletin, public.journal_bulletin from public, anon, authenticated;

-- 3. Verrou d'une période close ----------------------------------------------------------
-- Les écritures prennent le verrou en partage, la clôture en exclusif : aucune note ne
-- se glisse entre le contrôle des anomalies et le bulletin figé.
create or replace function public.exiger_periode_ouverte(p_trimestre_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform pg_advisory_xact_lock_shared(hashtextextended('bulletin:' || p_trimestre_id, 0));
    if exists (select 1 from public.bulletin_periode b
                where b.trimestre_id = p_trimestre_id and b.clos_le is not null) then
        raise exception 'Période close.' using errcode = 'PT409', detail = 'periode_close';
    end if;
end;
$$;

create or replace function public.verrouiller_evaluation_close()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op <> 'INSERT' then
        perform public.exiger_periode_ouverte(old.trimestre_id);
    end if;
    if tg_op <> 'DELETE' then
        perform public.exiger_periode_ouverte(new.trimestre_id);
        return new;
    end if;
    return old;
end;
$$;
drop trigger if exists trg_verrouiller_evaluation_close on public.evaluation;
create trigger trg_verrouiller_evaluation_close
    before insert or delete or update of matiere_id, trimestre_id, type, titre, date_evaluation, bareme, publiee_le
    on public.evaluation
    for each row execute function public.verrouiller_evaluation_close();

-- Pas à la suppression : un élève qui supprime son compte efface aussi ses notes.
create or replace function public.verrouiller_saisie_close()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.exiger_periode_ouverte(
        (select e.trimestre_id from public.evaluation e where e.id = new.evaluation_id));
    return new;
end;
$$;
drop trigger if exists trg_verrouiller_saisie_close on public.evaluation_note;
create trigger trg_verrouiller_saisie_close
    before insert or update on public.evaluation_note
    for each row execute function public.verrouiller_saisie_close();

-- Changer un coefficient changerait les moyennes d'un bulletin déjà rendu.
create or replace function public.verrouiller_referentiel_clos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- Comparaison ici plutôt que « update of » : 0024 doit pouvoir être rejouée.
    if tg_op = 'UPDATE' and (new.classe_id, new.matiere_id, new.coefficient)
                            is not distinct from (old.classe_id, old.matiere_id, old.coefficient) then
        return new;
    end if;
    if exists (
        select 1 from public.bulletin_periode b
          join public.trimestre t on t.id = b.trimestre_id
         where b.clos_le is not null
           and t.classe_id in (case when tg_op <> 'INSERT' then old.classe_id end,
                               case when tg_op <> 'DELETE' then new.classe_id end)
    ) then
        raise exception 'Référentiel verrouillé par une période close.'
            using errcode = 'PT409', detail = 'referentiel_verrouille';
    end if;
    return case when tg_op = 'DELETE' then old else new end;
end;
$$;
drop trigger if exists trg_verrouiller_referentiel_clos on public.maquette_pedagogique;
create trigger trg_verrouiller_referentiel_clos
    before insert or delete or update on public.maquette_pedagogique
    for each row execute function public.verrouiller_referentiel_clos();

-- 4. Contenu d'un bulletin ------------------------------------------------------------------
create or replace function public.periodes_classe(p_classe_id uuid)
returns table (trimestre_id uuid, nom text, rang integer, derniere boolean)
language sql
stable
security definer
set search_path = ''
as $$
    select x.id, x.nom, x.rang, x.rang = x.attendu
      from (
        select t.id, t.nom::text as nom,
               coalesce(p.rang::integer, (row_number() over (
                   order by t.date_debut nulls last, t.created_at, t.id))::integer) as rang,
               case when e.calendrier = 'semestre' then 2 else 3 end as attendu
          from public.trimestre t
          join public.classe c on c.id = t.classe_id
          join public.etablissement e on e.id = c.etablissement_id
          left join public.annee_periode p on p.id = t.annee_periode_id
         where t.classe_id = p_classe_id
      ) x
     where x.rang <= x.attendu;
$$;

create or replace function public.appreciation_auto(p_moyenne numeric)
returns text
language sql
immutable
set search_path = ''
as $$
    select case
        when p_moyenne is null then null
        when round(p_moyenne, 2) >= 18 then 'Excellent'
        when round(p_moyenne, 2) >= 16 then 'Très bien'
        when round(p_moyenne, 2) >= 14 then 'Bien'
        when round(p_moyenne, 2) >= 12 then 'Assez bien'
        when round(p_moyenne, 2) >= 10 then 'Passable'
        when round(p_moyenne, 2) >= 8 then 'Insuffisant'
        when round(p_moyenne, 2) >= 7 then 'Médiocre'
        else 'Très faible'
    end;
$$;

create or replace function public.contenu_bulletins(p_trimestre_id uuid)
returns table (inscription_id uuid, eleve_id uuid, contenu jsonb)
language sql
stable
security definer
set search_path = ''
as $$
    with classe as materialized (
        select c.id, c.nom, c.niveau, c.serie, c.annee_scolaire, p.rang, p.nom as periode, p.derniere,
               e.nom as ecole, e.ville, e.departement, e.commune, e.entete_bulletin, e.calendrier,
               e.seuil_tableau_honneur, e.seuil_encouragements, e.seuil_felicitations
          from public.trimestre t
          join public.classe c on c.id = t.classe_id
          join public.etablissement e on e.id = c.etablissement_id
          join public.periodes_classe(c.id) p on p.trimestre_id = t.id
         where t.id = p_trimestre_id
    ),
    officielles as materialized (
        select o.* from public.moyennes_officielles(array(select c.id from classe c)) o
    ),
    generales as materialized (
        select o.* from officielles o where o.matiere_id is null
    ),
    du_bulletin as materialized (
        select o.* from officielles o, classe c where o.rang = c.rang and o.matiere_id is not null
    ),
    par_matiere as materialized (
        select o.matiere_id, min(o.moyenne) as min, max(o.moyenne) as max, avg(o.moyenne) as moyenne
          from du_bulletin o group by 1
    ),
    professeurs as materialized (
        select pm.matiere_id, nullif(btrim(concat_ws(' ', u.prenom, u.nom)), '') as nom
          from classe c
          join public.professeur_matiere pm on pm.classe_id = c.id
          join public.professeur p on p.id = pm.professeur_id
          join public.utilisateur u on u.id = p.utilisateur_id
    ),
    lignes as materialized (
        select o.inscription_id,
               jsonb_agg(jsonb_build_object(
                   'matiere_id', o.matiere_id, 'nom', m.nom, 'coefficient', o.coefficient,
                   'interrogations', o.interrogations, 'devoirs', coalesce(to_jsonb(o.devoirs), '[]'),
                   'composition', o.composition, 'moyenne', o.moyenne, 'rang', o.place,
                   'ex_aequo', o.ex_aequo, 'etat', o.etat,
                   'min', x.min, 'max', x.max, 'moyenne_classe', x.moyenne, 'professeur', pr.nom,
                   'appreciation', coalesce(a.texte, public.appreciation_auto(o.moyenne)),
                   'appreciation_saisie', a.texte) order by m.nom) as matieres,
               sum(o.coefficient * o.moyenne) as points,
               sum(o.coefficient) filter (where o.moyenne is not null) as coefficients
          from du_bulletin o
          join public.matiere m on m.id = o.matiere_id
          left join par_matiere x on x.matiere_id = o.matiere_id
          left join professeurs pr on pr.matiere_id = o.matiere_id
          left join public.bulletin_appreciation a
            on a.trimestre_id = p_trimestre_id and a.matiere_id = o.matiere_id
           and a.inscription_id = o.inscription_id
         group by o.inscription_id
    ),
    bilans as materialized (
        select g.inscription_id,
               jsonb_agg(jsonb_build_object('rang_periode', p.rang, 'nom', p.nom, 'moyenne', g.moyenne,
                                            'rang', g.place, 'ex_aequo', g.ex_aequo) order by p.rang) as liste
          from classe c
          join generales g on g.rang between 1 and c.rang
          join public.periodes_classe(c.id) p on p.rang = g.rang
         group by g.inscription_id
    ),
    resume as materialized (
        select count(g.moyenne) as classes, min(g.moyenne) as min, max(g.moyenne) as max, avg(g.moyenne) as moyenne
          from generales g, classe c where g.rang = c.rang
    )
    select e.inscription_id, e.eleve_id, jsonb_build_object(
        'ecole', jsonb_build_object('nom', c.ecole, 'ville', c.ville, 'commune', c.commune,
                                    'departement', c.departement, 'entete', c.entete_bulletin),
        'annee', c.annee_scolaire,
        'periode', jsonb_build_object('rang', c.rang, 'nom', c.periode, 'derniere', c.derniere,
                                      'calendrier', c.calendrier),
        'classe', jsonb_build_object('nom', c.nom, 'niveau', c.niveau, 'serie', c.serie,
            'effectif', (select count(*) from public.eleves_de_classe(c.id)),
            'professeur_principal', (
                select nullif(btrim(concat_ws(' ', u.prenom, u.nom)), '')
                  from public.professeur_classe pc
                  join public.professeur p on p.id = pc.professeur_id
                  join public.utilisateur u on u.id = p.utilisateur_id
                 where pc.classe_id = c.id and pc.est_principal),
            'classes', s.classes, 'min', s.min, 'max', s.max, 'moyenne', s.moyenne),
        'eleve', jsonb_build_object('nom', e.nom, 'prenom', e.prenom,
            'date_naissance', (select max(le.date_naissance) from public.liste_eleve le
                                where le.inscription_id = e.inscription_id)),
        'matieres', coalesce(l.matieres, '[]'),
        'points', l.points, 'coefficients', l.coefficients,
        'moyenne', g.moyenne, 'rang', g.place, 'ex_aequo', coalesce(g.ex_aequo, false),
        'etat', coalesce(g.etat, 'incomplete'),
        'bilans', coalesce(b.liste, '[]'),
        'annuelle', case when c.derniere then jsonb_build_object(
            'moyenne', an.moyenne, 'rang', an.place, 'ex_aequo', coalesce(an.ex_aequo, false),
            'etat', coalesce(an.etat, 'incomplete')) end,
        'appreciation', k.appreciation,
        'distinction', nullif(coalesce(k.distinction, case
            when k.sanction is not null or g.etat is distinct from 'complete' then null
            when round(g.moyenne, 2) >= c.seuil_felicitations then 'felicitations'
            when round(g.moyenne, 2) >= c.seuil_encouragements then 'encouragements'
            when round(g.moyenne, 2) >= c.seuil_tableau_honneur then 'tableau_honneur' end), 'aucune'),
        'sanction', k.sanction,
        'decision', case when c.derniere then k.decision end,
        'heures_absence', k.heures_absence)
      from classe c
     cross join resume s
     cross join lateral public.eleves_de_classe(c.id) e
      left join lignes l on l.inscription_id = e.inscription_id
      left join bilans b on b.inscription_id = e.inscription_id
      left join generales g on g.inscription_id = e.inscription_id and g.rang = c.rang
      left join generales an on an.inscription_id = e.inscription_id and an.rang = 0
      left join public.bulletin_conseil k
        on k.trimestre_id = p_trimestre_id and k.inscription_id = e.inscription_id;
$$;

-- 5. Lecture par l'établissement ---------------------------------------------------------------
create or replace function public.lire_bulletins(p_classe_id uuid, p_trimestre_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_etat public.bulletin_periode%rowtype;
    v_periode record;
    v_direction boolean;
begin
    if auth.uid() is null or p_classe_id is null or not public.can_manage_class(p_classe_id) then
        raise exception 'Classe non gérée par ce compte.'
            using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    select * into v_periode from public.periodes_classe(p_classe_id) p where p.trimestre_id = p_trimestre_id;
    if not found then
        raise exception 'Période hors classe.' using errcode = 'PT422', detail = 'periode_invalide';
    end if;
    select * into v_etat from public.bulletin_periode b where b.trimestre_id = p_trimestre_id;
    v_direction := public.ma_fonction_etablissement(
        (select c.etablissement_id from public.classe c where c.id = p_classe_id)) in ('directeur', 'censeur');

    return jsonb_build_object(
        'close_le', v_etat.clos_le,
        'publiee_le', v_etat.publie_le,
        'derniere', v_periode.derniere,
        'droits', jsonb_build_object(
            'cloturer', coalesce(v_direction, false),
            'conseil', public.peut_valider_entree_classe(p_classe_id),
            'matieres', coalesce((
                select jsonb_agg(distinct m.matiere_id) from public.maquette_pedagogique m
                 where m.classe_id = p_classe_id and public.peut_noter_matiere(p_classe_id, m.matiere_id)), '[]')),
        'reglages', (
            select jsonb_build_object('etablissement_id', e.id, 'entete', e.entete_bulletin,
                       'tableau_honneur', e.seuil_tableau_honneur, 'encouragements', e.seuil_encouragements,
                       'felicitations', e.seuil_felicitations, 'passage', e.seuil_passage)
              from public.classe c join public.etablissement e on e.id = c.etablissement_id
             where c.id = p_classe_id),
        'journal', coalesce((
            select jsonb_agg(jsonb_build_object('action', j.action, 'motif', j.motif, 'cree_le', j.created_at,
                       'auteur', nullif(btrim(concat_ws(' ', u.prenom, u.nom)), '')) order by j.id desc)
              from public.journal_bulletin j
              left join public.utilisateur u on u.id = j.auteur_id
             where j.trimestre_id = p_trimestre_id), '[]'),
        'eleves', case when v_etat.clos_le is not null then coalesce((
            select jsonb_agg(jsonb_build_object('inscription_id', b.inscription_id, 'contenu', b.contenu)
                       order by b.contenu->'eleve'->>'nom', b.contenu->'eleve'->>'prenom', b.inscription_id)
              from public.bulletin b where b.trimestre_id = p_trimestre_id), '[]')
        else coalesce((
            select jsonb_agg(jsonb_build_object('inscription_id', x.inscription_id, 'contenu', x.contenu,
                       'distinction_choisie', k.distinction)
                       order by x.contenu->'eleve'->>'nom', x.contenu->'eleve'->>'prenom', x.inscription_id)
              from public.contenu_bulletins(p_trimestre_id) x
              left join public.bulletin_conseil k
                on k.trimestre_id = p_trimestre_id and k.inscription_id = x.inscription_id), '[]') end);
end;
$$;

-- 6. Écritures --------------------------------------------------------------------------------------
-- Classe de la période, si l'année et la période sont ouvertes.
create or replace function public.classe_periode_ouverte(p_trimestre_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe public.classe%rowtype;
begin
    select c.* into v_classe from public.classe c
      join public.trimestre t on t.classe_id = c.id where t.id = p_trimestre_id;
    if not found or not public.can_manage_class(v_classe.id) then
        raise exception 'Classe non gérée par ce compte.'
            using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    if v_classe.annee_close then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
    perform public.exiger_periode_ouverte(p_trimestre_id);
    return v_classe.id;
end;
$$;

-- p_lignes : [{"inscription_id", "texte"}] ; texte vide : retour à l'appréciation automatique.
create or replace function public.enregistrer_appreciations(p_trimestre_id uuid, p_matiere_id uuid, p_lignes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid := public.classe_periode_ouverte(p_trimestre_id);
    v record;
begin
    if not public.peut_noter_matiere(v_classe, p_matiere_id) then
        raise exception 'Matière non attribuée à ce compte.'
            using errcode = 'PT403', detail = 'matiere_non_attribuee';
    end if;
    if jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_array_length(p_lignes) > 300 then
        raise exception 'Saisie invalide.' using errcode = 'PT422', detail = 'appreciation_invalide';
    end if;
    for v in select x.inscription_id, nullif(btrim(x.texte), '') as texte
               from jsonb_to_recordset(p_lignes) as x (inscription_id uuid, texte text) loop
        if not exists (select 1 from public.eleves_de_classe(v_classe) e
                        where e.inscription_id = v.inscription_id and e.actif) then
            raise exception 'Élève hors de la classe.' using errcode = 'PT409', detail = 'eleve_hors_classe';
        end if;
        if char_length(v.texte) > 200 then
            raise exception 'Appréciation trop longue.' using errcode = 'PT422', detail = 'appreciation_invalide';
        end if;
        if v.texte is null then
            delete from public.bulletin_appreciation a
             where a.trimestre_id = p_trimestre_id and a.matiere_id = p_matiere_id
               and a.inscription_id = v.inscription_id;
        else
            insert into public.bulletin_appreciation (trimestre_id, matiere_id, inscription_id, texte, auteur_id)
            values (p_trimestre_id, p_matiere_id, v.inscription_id, v.texte, auth.uid())
            on conflict (trimestre_id, matiere_id, inscription_id) do update
               set texte = excluded.texte, auteur_id = excluded.auteur_id;
        end if;
    end loop;
end;
$$;

create or replace function public.enregistrer_conseil(p_trimestre_id uuid, p_lignes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid := public.classe_periode_ouverte(p_trimestre_id);
    v record;
begin
    if not public.peut_valider_entree_classe(v_classe) then
        raise exception 'Réservé au professeur principal et à la direction.'
            using errcode = 'PT403', detail = 'conseil_reserve';
    end if;
    if jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_array_length(p_lignes) > 300 then
        raise exception 'Saisie invalide.' using errcode = 'PT422', detail = 'conseil_invalide';
    end if;
    for v in select x.inscription_id, nullif(btrim(x.appreciation), '') as appreciation, x.distinction,
                    x.sanction, x.decision, x.heures_absence
               from jsonb_to_recordset(p_lignes) as x (
                    inscription_id uuid, appreciation text, distinction text, sanction text,
                    decision text, heures_absence integer) loop
        if not exists (select 1 from public.eleves_de_classe(v_classe) e
                        where e.inscription_id = v.inscription_id and e.actif) then
            raise exception 'Élève hors de la classe.' using errcode = 'PT409', detail = 'eleve_hors_classe';
        end if;
        begin
            insert into public.bulletin_conseil as k (
                trimestre_id, inscription_id, appreciation, distinction, sanction, decision, heures_absence, auteur_id)
            values (p_trimestre_id, v.inscription_id, v.appreciation, v.distinction, v.sanction, v.decision,
                    v.heures_absence, auth.uid())
            on conflict (trimestre_id, inscription_id) do update
               set appreciation = excluded.appreciation, distinction = excluded.distinction,
                   sanction = excluded.sanction, decision = excluded.decision,
                   heures_absence = excluded.heures_absence, auteur_id = excluded.auteur_id;
        exception when check_violation then
            raise exception 'Saisie invalide.' using errcode = 'PT422', detail = 'conseil_invalide';
        end;
    end loop;
end;
$$;

-- Directeur ou censeur, sur une année ouverte.
create or replace function public.exiger_cloture(p_trimestre_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe public.classe%rowtype;
begin
    select c.* into v_classe from public.classe c
      join public.trimestre t on t.classe_id = c.id where t.id = p_trimestre_id;
    if not found or coalesce(public.ma_fonction_etablissement(v_classe.etablissement_id), '')
                    not in ('directeur', 'censeur') then
        raise exception 'Réservé au directeur et au censeur.'
            using errcode = 'PT403', detail = 'cloture_reservee';
    end if;
    if v_classe.annee_close then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
    -- Une seule opération à la fois sur les périodes d'une classe.
    perform 1 from public.classe c where c.id = v_classe.id for no key update;
    perform pg_advisory_xact_lock(hashtextextended('bulletin:' || p_trimestre_id, 0));
    return v_classe.id;
end;
$$;

create or replace function public.cloturer_periode(p_trimestre_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid := public.exiger_cloture(p_trimestre_id);
    v_rang integer;
    v_nombre integer;
begin
    if exists (select 1 from public.bulletin_periode b where b.trimestre_id = p_trimestre_id and b.clos_le is not null) then
        return 0;
    end if;
    select p.rang into v_rang from public.periodes_classe(v_classe) p where p.trimestre_id = p_trimestre_id;
    if v_rang is null then
        raise exception 'Période hors calendrier.' using errcode = 'PT422', detail = 'periode_invalide';
    end if;
    if exists (
        select 1 from public.periodes_classe(v_classe) p
          left join public.bulletin_periode b on b.trimestre_id = p.trimestre_id
         where p.rang < v_rang and b.clos_le is null
    ) then
        raise exception 'Période précédente ouverte.' using errcode = 'PT409', detail = 'periode_precedente_ouverte';
    end if;
    if exists (
        select 1 from public.moyennes_officielles(array[v_classe]) o
         where o.rang = v_rang and o.matiere_id is not null and o.etat = 'incomplete'
    ) then
        raise exception 'Matières incomplètes.' using errcode = 'PT409', detail = 'moyennes_incompletes';
    end if;

    insert into public.bulletin (trimestre_id, inscription_id, eleve_id, contenu)
    select p_trimestre_id, x.inscription_id, x.eleve_id, x.contenu
      from public.contenu_bulletins(p_trimestre_id) x
     where x.contenu->>'moyenne' is not null;
    get diagnostics v_nombre = row_count;
    if v_nombre = 0 then
        raise exception 'Aucune moyenne.' using errcode = 'PT409', detail = 'aucun_bulletin';
    end if;
    insert into public.bulletin_periode (trimestre_id, clos_le) values (p_trimestre_id, now())
    on conflict (trimestre_id) do update set clos_le = excluded.clos_le, publie_le = null;
    insert into public.journal_bulletin (trimestre_id, auteur_id, action)
    values (p_trimestre_id, auth.uid(), 'cloture');
    return v_nombre;
end;
$$;

create or replace function public.rouvrir_periode(p_trimestre_id uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid := public.exiger_cloture(p_trimestre_id);
    v_motif text := btrim(coalesce(p_motif, ''));
begin
    if char_length(v_motif) not between 3 and 200 then
        raise exception 'Motif requis.' using errcode = 'PT422', detail = 'motif_requis';
    end if;
    if exists (
        select 1 from public.periodes_classe(v_classe) p
          join public.periodes_classe(v_classe) courante on courante.trimestre_id = p_trimestre_id
          join public.bulletin_periode b on b.trimestre_id = p.trimestre_id and b.clos_le is not null
         where p.rang > courante.rang
    ) then
        raise exception 'Période suivante close.' using errcode = 'PT409', detail = 'periode_suivante_close';
    end if;
    update public.bulletin_periode b set clos_le = null, publie_le = null
     where b.trimestre_id = p_trimestre_id and b.clos_le is not null;
    if not found then
        return;
    end if;
    delete from public.bulletin b where b.trimestre_id = p_trimestre_id;
    insert into public.journal_bulletin (trimestre_id, auteur_id, action, motif)
    values (p_trimestre_id, auth.uid(), 'reouverture', v_motif);
end;
$$;

create or replace function public.publier_bulletins(p_trimestre_id uuid, p_publier boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.exiger_cloture(p_trimestre_id);
    if not exists (select 1 from public.bulletin_periode b where b.trimestre_id = p_trimestre_id and b.clos_le is not null) then
        raise exception 'Période ouverte.' using errcode = 'PT409', detail = 'periode_ouverte';
    end if;
    update public.bulletin_periode b set publie_le = case when p_publier then now() end
     where b.trimestre_id = p_trimestre_id and (b.publie_le is not null) is distinct from p_publier;
    if found then
        insert into public.journal_bulletin (trimestre_id, auteur_id, action)
        values (p_trimestre_id, auth.uid(), case when p_publier then 'publication' else 'retrait' end);
    end if;
end;
$$;

create or replace function public.regler_bulletins(
    p_etablissement_id uuid, p_entete text, p_tableau_honneur numeric, p_encouragements numeric,
    p_felicitations numeric, p_passage numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if coalesce(public.ma_fonction_etablissement(p_etablissement_id), '') not in ('directeur', 'censeur') then
        raise exception 'Réservé au directeur et au censeur.'
            using errcode = 'PT403', detail = 'cloture_reservee';
    end if;
    if p_tableau_honneur is null or p_encouragements is null or p_felicitations is null or p_passage is null then
        raise exception 'Réglages invalides.' using errcode = 'PT422', detail = 'reglages_invalides';
    end if;
    update public.etablissement e
       set entete_bulletin = nullif(btrim(p_entete), ''), seuil_tableau_honneur = p_tableau_honneur,
           seuil_encouragements = p_encouragements, seuil_felicitations = p_felicitations,
           seuil_passage = p_passage
     where e.id = p_etablissement_id;
exception when check_violation or numeric_value_out_of_range then
    raise exception 'Réglages invalides.' using errcode = 'PT422', detail = 'reglages_invalides';
end;
$$;

-- 7. Lecture par l'élève et ses parents -----------------------------------------------------------------
-- p_eleve_id null : ses propres bulletins ; sinon, ceux d'un enfant au lien actif.
create or replace function public.mes_bulletins(p_eleve_id uuid default null)
returns table (id uuid, publie_le timestamptz, contenu jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
    v_eleve uuid := case when p_eleve_id is null then public.current_eleve_id() else p_eleve_id end;
begin
    if p_eleve_id is not null and not public.is_parent_of_student(p_eleve_id) then
        raise exception 'Aucun lien Parent-eleve actif.'
            using errcode = 'PT403', detail = 'parent_link_required';
    end if;
    return query
        select b.id, p.publie_le, b.contenu
          from public.bulletin b
          join public.bulletin_periode p on p.trimestre_id = b.trimestre_id
         where b.eleve_id = v_eleve and p.publie_le is not null
         order by b.contenu->>'annee' desc, (b.contenu->'periode'->>'rang')::integer desc;
end;
$$;

-- 8. Droits ----------------------------------------------------------------------------------------------
revoke all on function public.exiger_periode_ouverte(uuid) from public, anon, authenticated;
revoke all on function public.verrouiller_evaluation_close() from public, anon, authenticated;
revoke all on function public.verrouiller_saisie_close() from public, anon, authenticated;
revoke all on function public.verrouiller_referentiel_clos() from public, anon, authenticated;
revoke all on function public.periodes_classe(uuid) from public, anon, authenticated;
revoke all on function public.appreciation_auto(numeric) from public, anon, authenticated;
revoke all on function public.contenu_bulletins(uuid) from public, anon, authenticated;
revoke all on function public.classe_periode_ouverte(uuid) from public, anon, authenticated;
revoke all on function public.exiger_cloture(uuid) from public, anon, authenticated;
revoke all on function public.lire_bulletins(uuid, uuid) from public, anon;
revoke all on function public.enregistrer_appreciations(uuid, uuid, jsonb) from public, anon;
revoke all on function public.enregistrer_conseil(uuid, jsonb) from public, anon;
revoke all on function public.cloturer_periode(uuid) from public, anon;
revoke all on function public.rouvrir_periode(uuid, text) from public, anon;
revoke all on function public.publier_bulletins(uuid, boolean) from public, anon;
revoke all on function public.regler_bulletins(uuid, text, numeric, numeric, numeric, numeric) from public, anon;
revoke all on function public.mes_bulletins(uuid) from public, anon;
grant execute on function public.lire_bulletins(uuid, uuid) to authenticated;
grant execute on function public.enregistrer_appreciations(uuid, uuid, jsonb) to authenticated;
grant execute on function public.enregistrer_conseil(uuid, jsonb) to authenticated;
grant execute on function public.cloturer_periode(uuid) to authenticated;
grant execute on function public.rouvrir_periode(uuid, text) to authenticated;
grant execute on function public.publier_bulletins(uuid, boolean) to authenticated;
grant execute on function public.regler_bulletins(uuid, text, numeric, numeric, numeric, numeric) to authenticated;
grant execute on function public.mes_bulletins(uuid) to authenticated;

commit;
