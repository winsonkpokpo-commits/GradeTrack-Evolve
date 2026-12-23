-- =============================================================================
-- 0051 — Exports et journal des téléchargements (E7)
--
-- * liste     : professeurs de la classe et direction ;
-- * notes     : professeur de la matière et direction ;
-- * moyennes, absences : direction seulement.
-- * Lire les données d'un export l'inscrit au journal, dans la même transaction : pas de
--   fichier sans trace. Le journal est lu par le directeur.
--
-- Table sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

create table if not exists public.journal_export (
    id bigint generated always as identity primary key,
    etablissement_id uuid not null references public.etablissement (id) on delete cascade,
    classe_id uuid references public.classe (id) on delete set null,
    -- La trace reste lisible si la classe est supprimée.
    classe_nom text not null,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    type text not null check (type in ('liste', 'notes', 'moyennes', 'absences')),
    detail text,
    nb_lignes integer not null,
    created_at timestamptz not null default now()
);
create index if not exists journal_export_etablissement_idx on public.journal_export (etablissement_id, id desc);
create index if not exists journal_export_classe_idx on public.journal_export (classe_id);
create index if not exists journal_export_auteur_idx on public.journal_export (auteur_id);
alter table public.journal_export enable row level security;
revoke all on table public.journal_export from public, anon, authenticated;

-- Ce que le compte connecté peut télécharger pour une classe.
create or replace function public.exports_classe(p_classe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_direction boolean := public.est_vie_scolaire(p_classe_id);
begin
    if auth.uid() is null or p_classe_id is null or not (v_direction or public.can_manage_class(p_classe_id)) then
        raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return jsonb_build_object(
        'direction', v_direction,
        'matieres', coalesce((
            select jsonb_agg(jsonb_build_object('id', m.id, 'nom', m.nom) order by m.nom, m.id)
              from public.matiere m
             where m.id in (select q.matiere_id from public.maquette_pedagogique q where q.classe_id = p_classe_id)
               and (v_direction or public.peut_noter_matiere(p_classe_id, m.id))), '[]'),
        'periodes', coalesce((
            select jsonb_agg(jsonb_build_object('rang', p.rang, 'nom', p.nom) order by p.rang)
              from public.periodes_classe(p_classe_id) p), '[]'));
end;
$$;

-- {"classe", "detail", "colonnes": [{"titre", "type"}], "lignes": [[...]]}. Rang 0 : l'année.
create or replace function public.exporter_classe(p_classe_id uuid, p_type text, p_matiere_id uuid, p_rang integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
    v_direction boolean := public.est_vie_scolaire(p_classe_id);
    v_classe public.classe%rowtype;
    v_detail text;
    v_colonnes jsonb;
    v_lignes jsonb;
    v_naissance boolean;
begin
    select c.* into v_classe from public.classe c where c.id = p_classe_id;
    if auth.uid() is null or v_classe.id is null or not (v_direction or public.can_manage_class(p_classe_id)) then
        raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    if p_type is null or p_type not in ('liste', 'notes', 'moyennes', 'absences') then
        raise exception 'Export inconnu.' using errcode = 'PT422', detail = 'export_invalide';
    end if;
    if not v_direction and (p_type in ('moyennes', 'absences')
       or (p_type = 'notes' and not public.peut_noter_matiere(p_classe_id, p_matiere_id))) then
        raise exception 'Export réservé.' using errcode = 'PT403', detail = 'export_reserve';
    end if;

    if p_type = 'liste' then
        -- La date de naissance suit la règle de la liste officielle (0039).
        v_naissance := v_direction or public.peut_valider_entree_classe(p_classe_id);
        v_colonnes := '[{"titre":"Nom","type":"texte"},{"titre":"Prénom","type":"texte"}]'::jsonb
            || case when v_naissance then '[{"titre":"Date de naissance","type":"date"}]'::jsonb else '[]' end
            || '[{"titre":"GradeTrack","type":"texte"}]'::jsonb;
        select coalesce(jsonb_agg(jsonb_build_array(x.nom, x.prenom)
                   || case when v_naissance then jsonb_build_array(x.naissance) else '[]' end
                   || jsonb_build_array(x.statut) order by lower(x.nom), lower(x.prenom), x.id), '[]')
          into v_lignes
          from (select e.inscription_id as id, e.nom, e.prenom, l.date_naissance as naissance, 'Dans la classe' as statut
                  from public.eleves_de_classe(p_classe_id) e
                  left join public.liste_eleve l on l.inscription_id = e.inscription_id and l.classe_id = p_classe_id
                union all
                select l.id, l.nom, l.prenom, l.date_naissance, 'Pas encore inscrit'
                  from public.liste_eleve l where l.classe_id = p_classe_id and l.inscription_id is null) x;

    elsif p_type = 'notes' then
        select m.nom into v_detail from public.matiere m
         where m.id = p_matiere_id
           and exists (select 1 from public.maquette_pedagogique q where q.classe_id = p_classe_id and q.matiere_id = m.id);
        if v_detail is null then
            raise exception 'Matière invalide.' using errcode = 'PT422', detail = 'matiere_invalide';
        end if;
        with evaluations as materialized (
            select v.id, v.titre, v.bareme, v.date_evaluation as jour, t.nom::text as periode,
                   row_number() over (order by v.date_evaluation, v.id) as n
              from public.evaluation v join public.trimestre t on t.id = v.trimestre_id
             where v.classe_id = p_classe_id and v.matiere_id = p_matiere_id and v.publiee_le is not null
        ),
        periodes as materialized (
            select p.rang, p.nom from public.periodes_classe(p_classe_id) p union all select 0, null
        ),
        moyennes as materialized (
            select o.inscription_id, o.rang, round(o.moyenne, 2) as moyenne
              from public.moyennes_officielles(array[p_classe_id]) o where o.matiere_id = p_matiere_id
        )
        select '[{"titre":"Nom","type":"texte"},{"titre":"Prénom","type":"texte"}]'::jsonb
               || coalesce((select jsonb_agg(jsonb_build_object('type', 'note', 'titre',
                      concat_ws(', ', v.titre, v.periode, to_char(v.jour, 'DD/MM/YYYY'), 'sur ' || trim_scale(v.bareme))) order by v.n)
                      from evaluations v), '[]')
               || (select jsonb_agg(jsonb_build_object('type', 'note', 'titre',
                      case when p.rang = 0 then 'Moyenne de l’année' else 'Moyenne, ' || p.nom end) order by p.rang = 0, p.rang)
                      from periodes p),
               coalesce((select jsonb_agg(jsonb_build_array(e.nom, e.prenom)
                      || coalesce((select jsonb_agg(case n.statut when 'note' then to_jsonb(n.valeur)
                                when 'absent' then to_jsonb('Absent'::text) when 'dispense' then to_jsonb('Dispensé'::text) end order by v.n)
                             from evaluations v left join public.evaluation_note n
                               on n.evaluation_id = v.id and n.inscription_id = e.inscription_id), '[]')
                      || (select jsonb_agg(o.moyenne order by p.rang = 0, p.rang)
                            from periodes p left join moyennes o on o.rang = p.rang and o.inscription_id = e.inscription_id)
                      order by lower(e.nom), lower(e.prenom), e.inscription_id)
                      from public.eleves_de_classe(p_classe_id) e), '[]')
          into v_colonnes, v_lignes;

    elsif p_type = 'moyennes' then
        if p_rang = 0 then
            v_detail := 'Année';
        else
            select p.nom into v_detail from public.periodes_classe(p_classe_id) p where p.rang = p_rang limit 1;
        end if;
        if v_detail is null then
            raise exception 'Période invalide.' using errcode = 'PT422', detail = 'periode_invalide';
        end if;
        with officielles as materialized (
            select * from public.moyennes_officielles(array[p_classe_id]) o where o.rang = p_rang
        ),
        matieres as materialized (
            select m.id, m.nom::text as nom, max(o.coefficient) as coefficient
              from officielles o join public.matiere m on m.id = o.matiere_id group by m.id, m.nom
        )
        select '[{"titre":"Rang","type":"entier"},{"titre":"Nom","type":"texte"},{"titre":"Prénom","type":"texte"},{"titre":"Moyenne générale","type":"note"},{"titre":"État","type":"texte"}]'::jsonb
               || coalesce((select jsonb_agg(jsonb_build_object('type', 'note', 'titre',
                      m.nom || coalesce(' (coef. ' || trim_scale(m.coefficient) || ')', '')) order by m.nom, m.id) from matieres m), '[]'),
               coalesce((select jsonb_agg(jsonb_build_array(g.place, e.nom, e.prenom, round(g.moyenne, 2),
                          case g.etat when 'complete' then 'Complète' when 'provisoire' then 'Provisoire'
                               when 'dispense' then 'Dispensé' else 'Incomplète' end)
                      || coalesce((select jsonb_agg(round(o.moyenne, 2) order by m.nom, m.id)
                             from matieres m left join officielles o on o.matiere_id = m.id and o.inscription_id = e.inscription_id), '[]')
                      order by g.place nulls last, lower(e.nom), lower(e.prenom), e.inscription_id)
                      from public.eleves_de_classe(p_classe_id) e
                      left join officielles g on g.inscription_id = e.inscription_id and g.matiere_id is null), '[]')
          into v_colonnes, v_lignes;

    else
        v_colonnes := '[{"titre":"Jour","type":"date"},{"titre":"Heure","type":"texte"},{"titre":"Nom","type":"texte"},{"titre":"Prénom","type":"texte"},{"titre":"Matière","type":"texte"},{"titre":"Statut","type":"texte"},{"titre":"Justifié","type":"texte"},{"titre":"Motif","type":"texte"}]';
        select coalesce(jsonb_agg(jsonb_build_array(a.jour, to_char(a.heure_debut, 'HH24:MI'), e.nom, e.prenom, m.nom,
                   case x.statut when 'absent' then 'Absent' else 'Retard' end,
                   case when x.justifie then 'Oui' else 'Non' end, x.motif)
                   order by a.jour desc, a.heure_debut, lower(e.nom), lower(e.prenom), e.inscription_id), '[]')
          into v_lignes
          from public.appel a
          join public.appel_absence x on x.appel_id = a.id
          join public.eleves_de_classe(p_classe_id) e on e.inscription_id = x.inscription_id
          join public.matiere m on m.id = a.matiere_id
         where a.classe_id = p_classe_id;
    end if;

    insert into public.journal_export (etablissement_id, classe_id, classe_nom, auteur_id, type, detail, nb_lignes)
    values (v_classe.etablissement_id, v_classe.id, v_classe.nom, auth.uid(), p_type, v_detail, jsonb_array_length(v_lignes));
    return jsonb_build_object('classe', v_classe.nom, 'detail', v_detail, 'colonnes', v_colonnes, 'lignes', v_lignes);
end;
$$;

-- Les 100 derniers téléchargements de l'école, pour son directeur.
create or replace function public.lister_exports(p_etablissement_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if public.ma_fonction_etablissement(p_etablissement_id) is distinct from 'directeur' then
        raise exception 'Journal réservé au directeur.' using errcode = 'PT403', detail = 'journal_reserve';
    end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object('id', z.id, 'type', z.type, 'detail', z.detail, 'classe', z.classe_nom,
                   'nb_lignes', z.nb_lignes, 'le', z.created_at,
                   'auteur', nullif(concat_ws(' ', u.prenom, u.nom), '')) order by z.id desc)
          from (select j.* from public.journal_export j where j.etablissement_id = p_etablissement_id
                 order by j.id desc limit 100) z
          left join public.utilisateur u on u.id = z.auteur_id), '[]');
end;
$$;

do $$
declare
    f text;
begin
    foreach f in array array['exports_classe(uuid)', 'exporter_classe(uuid, text, uuid, integer)', 'lister_exports(uuid)']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;

commit;
