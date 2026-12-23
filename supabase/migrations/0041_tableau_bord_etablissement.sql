-- =============================================================================
-- 0041 — Tableau de bord de l'établissement (E1, sixième tranche)
--
-- Une ligne par classe de l'année en cours : effectif, moyenne, élèves sous 10 et
-- ce qui reste à compléter. Aucun nom ni aucune note d'élève n'est renvoyé.
--
-- Moyennes : même règle que lib/classe/synthese.ts (vue d'ensemble de la classe).
-- Toute modification de l'une doit être reportée dans l'autre.
--
-- Rejouable. Aucune table, aucune politique.
-- =============================================================================
begin;

-- p_rang null : toute l'année ; sinon 1re, 2e ou 3e période.
-- Rejeu après 0044, qui ajoute des colonnes au résultat.
drop function if exists public.tableau_bord_etablissement(uuid, integer);
create or replace function public.tableau_bord_etablissement(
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
    moyenne numeric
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
        select t.id,
               coalesce(p.rang::integer, (row_number() over (
                   partition by t.classe_id order by t.date_debut nulls last, t.created_at, t.id
               ))::integer) as rang
          from public.trimestre t
          join classes c on c.id = t.classe_id
          left join public.annee_periode p on p.id = t.annee_periode_id
    ),
    notes as (
        select s.classe_id, s.eleve_id, n.matiere_id, n.valeur, n.coefficient
          from inscrits s
          join public.note n on n.inscription_id = s.id and n.eleve_id = s.eleve_id
          left join periodes p on p.id = n.trimestre_id
         where p_rang is null or p.rang = p_rang
    ),
    referentiel as (
        select distinct on (m.classe_id, m.matiere_id) m.classe_id, m.matiere_id, m.coefficient
          from public.maquette_pedagogique m
          join classes c on c.id = m.classe_id
         where m.matiere_id is not null
         order by m.classe_id, m.matiere_id, m.created_at desc
    ),
    par_matiere as (
        select n.classe_id, n.eleve_id, n.matiere_id,
               sum(n.valeur * n.coefficient) / sum(n.coefficient) as moyenne
          from notes n
         group by 1, 2, 3
    ),
    par_eleve as (
        select x.classe_id, x.eleve_id,
               sum(x.moyenne * coalesce(r.coefficient, 1)) / sum(coalesce(r.coefficient, 1)) as moyenne
          from par_matiere x
          left join referentiel r on r.classe_id = x.classe_id and r.matiere_id = x.matiere_id
         group by 1, 2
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
           (select count(*)::integer from par_eleve e where e.classe_id = c.id),
           (select count(*)::integer from par_eleve e where e.classe_id = c.id and e.moyenne < 10),
           (select round(avg(e.moyenne), 4) from par_eleve e where e.classe_id = c.id)
      from classes c
     order by c.nom, c.id;
end;
$$;
revoke all on function public.tableau_bord_etablissement(uuid, integer) from public, anon;
grant execute on function public.tableau_bord_etablissement(uuid, integer) to authenticated;

commit;
