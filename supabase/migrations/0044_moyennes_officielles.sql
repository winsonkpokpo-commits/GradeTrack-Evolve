-- =============================================================================
-- 0044 — Moyennes officielles, rangs et anomalies (E2, deuxième tranche)
--
-- moyennes_officielles est la seule source de la règle :
--   matière  : (moyenne des interrogations + chaque devoir + composition) / nombre de termes,
--              donc / 3 avec un devoir et / 4 avec deux ;
--   générale : moyennes des matières pondérées par le coefficient du référentiel ;
--   annuelle : (T1 + T2 + T3) / 3, ou (S1 + 2 × S2) / 3 en semestres.
--
-- Seules comptent les évaluations publiées des matières du référentiel. Absent : 0.
-- Dispensé : l'évaluation ne compte pas ; dispensé de tout, la matière non plus.
-- Sans interrogation, sans devoir ou sans composition, ou avec une saisie manquante :
-- pas de moyenne dans la matière, et la moyenne générale est « provisoire ».
-- Les notes saisies avant les évaluations n'ont pas de type : elles ne comptent pas.
--
-- Calcul en pleine précision ; rangs et seuil de 10 sur la valeur affichée (2 décimales).
-- Rejouable. Aucune table, aucune politique.
-- =============================================================================
begin;

-- 1. La règle ---------------------------------------------------------------------
-- rang 1 à 3 : période ; 0 : année. matiere_id null : moyenne générale.
-- etat : complete, provisoire (valeur non définitive), incomplete (pas de valeur), dispense.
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
               array(select t.type
                       from unnest(array['interrogation', 'devoir', 'composition']) with ordinality t (type, n)
                      where t.type <> all (coalesce(f.types, '{}'))
                      order by t.n) as manque
          from (select distinct x.classe_id, x.rang from periodes x) p
          join referentiel r on r.classe_id = p.classe_id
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

-- 2. Une classe -------------------------------------------------------------------
-- p_rang null : l'année. Lecture : direction et professeurs de la classe.
create or replace function public.moyennes_classe(p_classe_id uuid, p_rang integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
    v_rang constant integer := coalesce(p_rang, 0);
begin
    if auth.uid() is null or p_classe_id is null or not public.can_manage_class(p_classe_id) then
        raise exception 'Classe non gérée par ce compte.'
            using errcode = 'PT403', detail = 'classe_non_geree';
    end if;

    return (
        with officielles as materialized (
            select * from public.moyennes_officielles(array[p_classe_id])
        ),
        periodes as (
            select t.id, t.nom, t.date_debut, t.date_fin,
                   coalesce(p.rang::integer, (row_number() over (
                       order by t.date_debut nulls last, t.created_at, t.id))::integer) as rang
              from public.trimestre t
              left join public.annee_periode p on p.id = t.annee_periode_id
             where t.classe_id = p_classe_id
        ),
        choisies as (select o.* from officielles o where o.rang = v_rang)
        select jsonb_build_object(
            'calendrier', (select e.calendrier from public.classe c
                             join public.etablissement e on e.id = c.etablissement_id
                            where c.id = p_classe_id),
            'periodes', coalesce((
                select jsonb_agg(jsonb_build_object('rang', p.rang, 'trimestre_id', p.id, 'nom', p.nom,
                           'date_debut', p.date_debut, 'date_fin', p.date_fin) order by p.rang, p.id)
                  from periodes p where p.rang <= 3), '[]'),
            'matieres', coalesce((
                select jsonb_agg(to_jsonb(x) order by x.nom)
                  from (
                    select o.matiere_id, m.nom, o.coefficient, avg(o.moyenne) as moyenne,
                           min(o.moyenne) as min, max(o.moyenne) as max,
                           count(o.moyenne) as nb_eleves,
                           count(*) filter (where round(o.moyenne, 2) < 10) as nb_sous_moyenne
                      from choisies o join public.matiere m on m.id = o.matiere_id
                     group by o.matiere_id, m.nom, o.coefficient
                  ) x), '[]'),
            'eleves', coalesce((
                select jsonb_agg(jsonb_build_object(
                           'eleve_id', e.eleve_id, 'nom', e.nom, 'prenom', e.prenom,
                           'moyenne', g.moyenne, 'rang', g.place, 'ex_aequo', coalesce(g.ex_aequo, false),
                           'etat', coalesce(g.etat, 'incomplete'),
                           'matieres', coalesce(d.detail, '[]'))
                       order by g.place nulls last, e.nom, e.prenom, e.eleve_id)
                  from public.eleves_de_classe(p_classe_id) e
                  left join choisies g on g.inscription_id = e.inscription_id and g.matiere_id is null
                  left join (
                    select o.inscription_id, jsonb_agg(jsonb_build_object(
                               'matiere_id', o.matiere_id, 'interrogations', o.interrogations,
                               'devoirs', coalesce(to_jsonb(o.devoirs), '[]'), 'composition', o.composition,
                               'moyenne', o.moyenne, 'rang', o.place, 'ex_aequo', o.ex_aequo,
                               'etat', o.etat) order by m.nom) as detail
                      from choisies o join public.matiere m on m.id = o.matiere_id
                     group by o.inscription_id
                  ) d on d.inscription_id = e.inscription_id), '[]'),
            -- Une période pas encore commencée n'a pas d'anomalie.
            'anomalies', coalesce((
                select jsonb_agg(to_jsonb(x) order by x.rang, x.matiere)
                  from (
                    select o.rang, o.matiere_id, m.nom as matiere, o.manque,
                           count(*) filter (where o.saisies_manquantes > 0) as eleves_sans_saisie
                      from officielles o join public.matiere m on m.id = o.matiere_id
                     where o.rang > 0 and o.etat = 'incomplete' and (v_rang = 0 or o.rang = v_rang)
                       and exists (select 1 from periodes p where p.rang = o.rang
                                      and coalesce(p.date_debut, current_date) <= current_date)
                     group by o.rang, o.matiere_id, m.nom, o.manque
                  ) x), '[]'),
            'notes_isolees', (
                select count(*) from public.note n
                  join public.eleves_de_classe(p_classe_id) e on e.inscription_id = n.inscription_id
                 where n.evaluation_id is null)
        )
    );
end;
$$;
revoke all on function public.moyennes_classe(uuid, integer) from public, anon;
grant execute on function public.moyennes_classe(uuid, integer) to authenticated;

-- 3. Tableau de bord : mêmes colonnes que 0041, plus provisoires et matieres_incompletes ---
-- p_rang null : toute l'année ; sinon 1re, 2e ou 3e période.
drop function if exists public.tableau_bord_etablissement(uuid, integer);
create function public.tableau_bord_etablissement(
    p_etablissement_id uuid,
    p_rang integer default null
)
returns table (
    classe_id uuid,
    nom text,
    niveau text,
    serie text,
    effectif integer,
    a_rejoindre integer,
    demandes integer,
    professeur_principal text,
    nb_professeurs integer,
    nb_matieres integer,
    matieres_sans_note text[],
    nb_notes integer,
    eleves_notes integer,
    sous_moyenne integer,
    moyenne numeric,
    provisoires integer,
    matieres_incompletes text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
    v_fonction text := public.ma_fonction_etablissement(p_etablissement_id);
begin
    if v_fonction is null then
        raise exception 'Établissement non géré par ce compte.'
            using errcode = 'PT403', detail = 'etablissement_non_gere';
    end if;

    return query
    with classes as (
        select c.id, c.nom, c.niveau, c.serie
          from public.classe c
         where c.etablissement_id = p_etablissement_id and not c.annee_close
    ),
    -- Mêmes élèves que lister_eleves_classe_scolaire.
    inscrits as (
        select i.id, i.classe_id, l.eleve_id
          from classes c
          join public.inscription_eleve_classe i on i.classe_id = c.id
          join public.liaison_eleve_etablissement l
            on l.id = i.liaison_id and l.etablissement_id = i.etablissement_id
         where i.statut in ('actif', 'ancien')
           and l.statut = 'actif'
           and (l.date_fin is null or l.date_fin >= current_date)
    ),
    -- Rang de la période de l'établissement, sinon ordre des dates de la classe.
    periodes as (
        select t.id, t.classe_id, t.date_fin,
               coalesce(p.rang::integer, (row_number() over (
                   partition by t.classe_id order by t.date_debut nulls last, t.created_at, t.id
               ))::integer) as rang
          from public.trimestre t
          join classes c on c.id = t.classe_id
          left join public.annee_periode p on p.id = t.annee_periode_id
    ),
    notes as (
        select s.classe_id, n.matiere_id
          from inscrits s
          join public.note n on n.inscription_id = s.id and n.eleve_id = s.eleve_id
          left join periodes p on p.id = n.trimestre_id
         where p_rang is null or p.rang = p_rang
    ),
    referentiel as (
        select distinct on (m.classe_id, m.matiere_id) m.classe_id, m.matiere_id
          from public.maquette_pedagogique m
          join classes c on c.id = m.classe_id
         where m.matiere_id is not null
         order by m.classe_id, m.matiere_id, m.created_at desc
    ),
    officielles as materialized (
        select o.* from public.moyennes_officielles(array(select c.id from classes c)) o
    ),
    generales as (
        select o.classe_id, o.moyenne, o.etat from officielles o
         where o.matiere_id is null and o.rang = coalesce(p_rang, 0) and o.moyenne is not null
    )
    select c.id, c.nom::text, c.niveau::text, c.serie::text,
           (select count(distinct s.eleve_id)::integer from inscrits s where s.classe_id = c.id),
           (select count(*)::integer from public.liste_eleve le
             where le.classe_id = c.id and le.inscription_id is null),
           case when v_fonction in ('directeur', 'censeur') then (
               select count(*)::integer from public.demande_classe d
                where d.classe_id = c.id and d.statut = 'en_attente'
                  and d.created_at > now() - interval '30 days'
           ) end,
           (select nullif(btrim(concat_ws(' ', u.prenom, u.nom)), '')
              from public.professeur_classe pc
              join public.professeur p on p.id = pc.professeur_id
              join public.utilisateur u on u.id = p.utilisateur_id
             where pc.classe_id = c.id and pc.est_principal),
           (select count(*)::integer from public.professeur_classe pc where pc.classe_id = c.id),
           (select count(*)::integer from referentiel r where r.classe_id = c.id),
           array(
               select m.nom::text from referentiel r
                 join public.matiere m on m.id = r.matiere_id
                where r.classe_id = c.id
                  and not exists (
                      select 1 from notes n
                       where n.classe_id = c.id and n.matiere_id = r.matiere_id)
                order by m.nom
           ),
           (select count(*)::integer from notes n where n.classe_id = c.id),
           (select count(*)::integer from generales g where g.classe_id = c.id),
           (select count(*)::integer from generales g where g.classe_id = c.id and round(g.moyenne, 2) < 10),
           (select round(avg(g.moyenne), 4) from generales g where g.classe_id = c.id),
           (select count(*)::integer from generales g where g.classe_id = c.id and g.etat = 'provisoire'),
           -- Toute l'année : seulement les périodes terminées, les autres sont encore en cours.
           array(
               select m.nom::text from public.matiere m
                where m.id in (
                    select o.matiere_id from officielles o
                     where o.classe_id = c.id and o.rang > 0 and o.etat = 'incomplete'
                       and case when p_rang is null
                           then exists (select 1 from periodes p
                                         where p.classe_id = c.id and p.rang = o.rang and p.date_fin < current_date)
                           else o.rang = p_rang end)
                order by m.nom
           )
      from classes c
     order by c.nom, c.id;
end;
$$;
revoke all on function public.tableau_bord_etablissement(uuid, integer) from public, anon;
grant execute on function public.tableau_bord_etablissement(uuid, integer) to authenticated;

commit;
