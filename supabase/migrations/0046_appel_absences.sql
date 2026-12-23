-- =============================================================================
-- 0046 — Appel et absences (E4)
--
-- 1. L'appel d'une séance : tout le monde est présent, on ne note que les absents et
--    les retards. Un appel sans ligne veut donc dire « tous présents ».
--    Qui : le professeur pour sa matière (7 jours en arrière au plus) et la vie
--    scolaire (directeur, censeur, surveillant général).
-- 2. Justification par la vie scolaire. C'est le seul droit d'écriture du surveillant,
--    avec l'appel : les fonctions vérifient ma_fonction_etablissement elles-mêmes.
-- 3. Le bulletin reprend les heures d'absence, sauf si le conseil en a saisi d'autres.
--    Une période close verrouille ses appels ; la justification reste possible.
-- 4. L'élève et ses parents liés lisent ses absences.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Tables ----------------------------------------------------------------------------------
create table if not exists public.appel (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    jour date not null,
    heure_debut time not null,
    heure_fin time not null,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now(),
    constraint appel_horaire_coherent check (heure_debut < heure_fin),
    -- Deux groupes de langue peuvent avoir cours à la même heure.
    constraint appel_unique unique (classe_id, jour, heure_debut, matiere_id)
);
create index if not exists appel_matiere_idx on public.appel (matiere_id);

create table if not exists public.appel_absence (
    appel_id uuid not null references public.appel (id) on delete cascade,
    inscription_id uuid not null references public.inscription_eleve_classe (id) on delete cascade,
    statut text not null check (statut in ('absent', 'retard')),
    justifie boolean not null default false,
    motif text check (char_length(motif) between 1 and 200),
    justifie_par uuid references public.utilisateur (id) on delete set null,
    primary key (appel_id, inscription_id)
);
create index if not exists appel_absence_inscription_idx on public.appel_absence (inscription_id);

alter table public.appel enable row level security;
alter table public.appel_absence enable row level security;
revoke all on table public.appel, public.appel_absence from public, anon, authenticated;

-- 2. Droits -----------------------------------------------------------------------------------
create or replace function public.est_vie_scolaire(p_classe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1 from public.classe c
         where c.id = p_classe_id and public.ma_fonction_etablissement(c.etablissement_id) is not null);
$$;

-- Le jour au Bénin, quel que soit le fuseau du serveur.
create or replace function public.aujourdhui_ecole()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Africa/Porto-Novo')::date; $$;

-- Matière, date, année et période : tout ce qui autorise à écrire un appel.
create or replace function public.exiger_appel(p_classe_id uuid, p_matiere_id uuid, p_jour date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_vie_scolaire boolean := public.est_vie_scolaire(p_classe_id);
    v_trimestre uuid;
begin
    if auth.uid() is null or not (v_vie_scolaire or public.peut_noter_matiere(p_classe_id, p_matiere_id)) then
        raise exception 'Appel non autorisé.' using errcode = 'PT403', detail = 'appel_non_autorise';
    end if;
    if not exists (select 1 from public.maquette_pedagogique m
                    where m.classe_id = p_classe_id and m.matiere_id = p_matiere_id) then
        raise exception 'Matière hors référentiel.' using errcode = 'PT422', detail = 'matiere_hors_referentiel';
    end if;
    if p_jour is null or p_jour > public.aujourdhui_ecole()
       or (not v_vie_scolaire and p_jour < public.aujourdhui_ecole() - 7) then
        raise exception 'Date invalide.' using errcode = 'PT422', detail = 'date_invalide';
    end if;
    if exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close) then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
    for v_trimestre in
        select t.id from public.trimestre t
         where t.classe_id = p_classe_id and p_jour between t.date_debut and t.date_fin order by t.id
    loop
        perform public.exiger_periode_ouverte(v_trimestre);
    end loop;
end;
$$;

-- 3. Faire l'appel ------------------------------------------------------------------------------
-- Séances du jour (emploi du temps et appels déjà faits) et liste des élèves.
create or replace function public.lire_appel(p_classe_id uuid, p_jour date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_vie_scolaire boolean := public.est_vie_scolaire(p_classe_id);
    v_ouvert boolean;
begin
    if auth.uid() is null or p_classe_id is null
       or not (v_vie_scolaire or public.can_manage_class(p_classe_id)) then
        raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    if p_jour is null then
        raise exception 'Date invalide.' using errcode = 'PT422', detail = 'date_invalide';
    end if;
    v_ouvert := p_jour <= public.aujourdhui_ecole()
        and (v_vie_scolaire or p_jour >= public.aujourdhui_ecole() - 7)
        and not exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close)
        and not exists (
            select 1 from public.trimestre t
              join public.bulletin_periode b on b.trimestre_id = t.id and b.clos_le is not null
             where t.classe_id = p_classe_id and p_jour between t.date_debut and t.date_fin);

    return jsonb_build_object(
        'ouvert', v_ouvert,
        'matieres', coalesce((
            select jsonb_agg(jsonb_build_object('matiere_id', x.id, 'nom', x.nom) order by x.nom)
              from (select distinct mt.id, mt.nom::text as nom
                      from public.maquette_pedagogique m join public.matiere mt on mt.id = m.matiere_id
                     where m.classe_id = p_classe_id and mt.code is distinct from 'CON'
                       and (v_vie_scolaire or public.peut_noter_matiere(p_classe_id, mt.id))) x), '[]'),
        'eleves', coalesce((
            select jsonb_agg(jsonb_build_object('inscription_id', e.inscription_id, 'nom', e.nom, 'prenom', e.prenom)
                       order by e.nom, e.prenom, e.inscription_id)
              from public.eleves_de_classe(p_classe_id) e where e.actif), '[]'),
        'seances', coalesce((
            with prevues as (
                select distinct d.matiere_id, d.heure_debut, d.heure_fin
                  from public.emploi_du_temps d
                 where d.classe_id = p_classe_id and d.matiere_id is not null
                   and d.jour_semaine = extract(isodow from p_jour)
            ),
            faits as (
                select a.*, nullif(btrim(concat_ws(' ', u.prenom, u.nom)), '') as auteur
                  from public.appel a left join public.utilisateur u on u.id = a.auteur_id
                 where a.classe_id = p_classe_id and a.jour = p_jour
            )
            select jsonb_agg(jsonb_build_object(
                       'matiere_id', s.matiere_id, 'matiere', mt.nom,
                       'heure_debut', to_char(s.debut, 'HH24:MI'), 'heure_fin', to_char(s.fin, 'HH24:MI'),
                       'appel_id', s.id, 'auteur', s.auteur,
                       'modifiable', v_ouvert and (v_vie_scolaire or public.peut_noter_matiere(p_classe_id, s.matiere_id)),
                       'absences', coalesce((
                           select jsonb_agg(jsonb_build_object('inscription_id', x.inscription_id, 'statut', x.statut,
                                      'justifie', x.justifie))
                             from public.appel_absence x where x.appel_id = s.id), '[]'))
                       order by s.debut, mt.nom, s.matiere_id)
              from (select coalesce(f.matiere_id, p.matiere_id) as matiere_id,
                           coalesce(f.heure_debut, p.heure_debut) as debut, coalesce(f.heure_fin, p.heure_fin) as fin,
                           f.id, f.auteur
                      from prevues p full join faits f
                        on f.matiere_id = p.matiere_id and f.heure_debut = p.heure_debut) s
              join public.matiere mt on mt.id = s.matiere_id), '[]'));
end;
$$;

-- p_lignes : absents et retards seulement, [{"inscription_id", "statut"}]. Refaire l'appel
-- d'une séance remplace la liste, sans perdre les justifications déjà données.
create or replace function public.enregistrer_appel(
    p_classe_id uuid, p_matiere_id uuid, p_jour date, p_debut time, p_fin time, p_lignes jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id uuid;
begin
    perform public.exiger_appel(p_classe_id, p_matiere_id, p_jour);
    if p_debut is null or p_fin is null or p_debut >= p_fin then
        raise exception 'Horaire invalide.' using errcode = 'PT422', detail = 'horaire_invalide';
    end if;
    if jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_array_length(p_lignes) > 300
       or exists (select 1 from jsonb_to_recordset(p_lignes) as x (inscription_id uuid, statut text)
                   where x.inscription_id is null or x.statut is null or x.statut not in ('absent', 'retard'))
       or (select count(*) <> count(distinct x.inscription_id)
             from jsonb_to_recordset(p_lignes) as x (inscription_id uuid)) then
        raise exception 'Appel invalide.' using errcode = 'PT422', detail = 'appel_invalide';
    end if;
    if exists (select 1 from jsonb_to_recordset(p_lignes) as x (inscription_id uuid)
                where not exists (select 1 from public.eleves_de_classe(p_classe_id) e
                                   where e.inscription_id = x.inscription_id and e.actif)) then
        raise exception 'Élève hors de la classe.' using errcode = 'PT409', detail = 'eleve_hors_classe';
    end if;

    insert into public.appel as a (classe_id, matiere_id, jour, heure_debut, heure_fin, auteur_id)
    values (p_classe_id, p_matiere_id, p_jour, p_debut, p_fin, auth.uid())
    on conflict (classe_id, jour, heure_debut, matiere_id) do update
       set heure_fin = excluded.heure_fin, auteur_id = excluded.auteur_id
    returning a.id into v_id;
    -- Les élèves partis de la classe gardent leur ligne : ils ne sont plus dans la liste.
    delete from public.appel_absence x
     where x.appel_id = v_id
       and x.inscription_id in (select e.inscription_id from public.eleves_de_classe(p_classe_id) e where e.actif)
       and x.inscription_id not in (select l.inscription_id from jsonb_to_recordset(p_lignes) as l (inscription_id uuid));
    insert into public.appel_absence (appel_id, inscription_id, statut)
    select v_id, l.inscription_id, l.statut from jsonb_to_recordset(p_lignes) as l (inscription_id uuid, statut text)
    on conflict (appel_id, inscription_id) do update set statut = excluded.statut;
    return v_id;
end;
$$;

-- Séance qui n'a pas eu lieu, ou appel fait à la mauvaise heure.
create or replace function public.supprimer_appel(p_appel_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.appel%rowtype;
begin
    select a.* into v from public.appel a where a.id = p_appel_id;
    if not found then
        raise exception 'Appel introuvable.' using errcode = 'PT404', detail = 'appel_introuvable';
    end if;
    perform public.exiger_appel(v.classe_id, v.matiere_id, v.jour);
    delete from public.appel a where a.id = p_appel_id;
end;
$$;

-- 4. Suivi et justification -------------------------------------------------------------------------
-- Une classe, ou toute l'école (vie scolaire seulement).
create or replace function public.lister_absences(p_etablissement_id uuid, p_classe_id uuid, p_du date, p_au date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or (p_etablissement_id is null) = (p_classe_id is null)
       or (p_classe_id is not null
           and not (public.est_vie_scolaire(p_classe_id) or public.can_manage_class(p_classe_id)))
       or (p_etablissement_id is not null and public.ma_fonction_etablissement(p_etablissement_id) is null) then
        raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    if p_du is null or p_au is null or p_au < p_du or p_au - p_du > 100 then
        raise exception 'Dates invalides.' using errcode = 'PT422', detail = 'date_invalide';
    end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                   'appel_id', a.id, 'inscription_id', x.inscription_id, 'nom', u.nom, 'prenom', u.prenom,
                   'classe_id', c.id, 'classe', c.nom, 'jour', a.jour,
                   'heure_debut', to_char(a.heure_debut, 'HH24:MI'), 'heure_fin', to_char(a.heure_fin, 'HH24:MI'),
                   'matiere', mt.nom, 'statut', x.statut, 'justifie', x.justifie, 'motif', x.motif)
                   order by a.jour desc, c.nom, u.nom, u.prenom, x.inscription_id, a.heure_debut)
          from public.appel a
          join public.appel_absence x on x.appel_id = a.id
          join public.classe c on c.id = a.classe_id
          join public.matiere mt on mt.id = a.matiere_id
          join public.inscription_eleve_classe i on i.id = x.inscription_id
          join public.liaison_eleve_etablissement l
            on l.id = i.liaison_id and l.statut = 'actif' and (l.date_fin is null or l.date_fin >= current_date)
          join public.eleve e on e.id = l.eleve_id
          join public.utilisateur u on u.id = e.utilisateur_id
         where a.jour between p_du and p_au
           and (a.classe_id = p_classe_id or c.etablissement_id = p_etablissement_id)), '[]');
end;
$$;

-- p_lignes : [{"appel_id", "inscription_id"}]. p_justifie false : retire la justification.
create or replace function public.justifier_absences(p_lignes jsonb, p_justifie boolean, p_motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_motif text := nullif(btrim(p_motif), '');
begin
    if p_justifie is null or jsonb_typeof(p_lignes) is distinct from 'array'
       or jsonb_array_length(p_lignes) not between 1 and 300 or char_length(v_motif) > 200 then
        raise exception 'Justification invalide.' using errcode = 'PT422', detail = 'justification_invalide';
    end if;
    -- Même réponse pour une absence inconnue ou d'une autre école.
    if exists (
        select 1 from jsonb_to_recordset(p_lignes) as l (appel_id uuid, inscription_id uuid)
          left join public.appel_absence x on x.appel_id = l.appel_id and x.inscription_id = l.inscription_id
          left join public.appel a on a.id = x.appel_id
         where a.id is null or not public.est_vie_scolaire(a.classe_id)) then
        raise exception 'Réservé à la vie scolaire.' using errcode = 'PT403', detail = 'justification_reservee';
    end if;
    update public.appel_absence x
       set justifie = p_justifie, motif = case when p_justifie then v_motif end,
           justifie_par = case when p_justifie then auth.uid() end
      from jsonb_to_recordset(p_lignes) as l (appel_id uuid, inscription_id uuid)
     where x.appel_id = l.appel_id and x.inscription_id = l.inscription_id;
end;
$$;

-- 5. L'élève et ses parents -------------------------------------------------------------------------------
create or replace function public.mes_absences(p_eleve_id uuid default null)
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
        select jsonb_agg(jsonb_build_object('jour', z.jour, 'heure_debut', to_char(z.heure_debut, 'HH24:MI'),
                   'heure_fin', to_char(z.heure_fin, 'HH24:MI'), 'matiere', z.matiere, 'classe', z.classe,
                   'statut', z.statut, 'justifie', z.justifie, 'motif', z.motif)
                   order by z.jour desc, z.heure_debut desc)
          from (
            select a.jour, a.heure_debut, a.heure_fin, mt.nom as matiere, c.nom as classe,
                   x.statut, x.justifie, x.motif
              from public.liaison_eleve_etablissement l
              join public.inscription_eleve_classe i on i.liaison_id = l.id
              join public.appel_absence x on x.inscription_id = i.id
              join public.appel a on a.id = x.appel_id
              join public.matiere mt on mt.id = a.matiere_id
              join public.classe c on c.id = a.classe_id
             where l.eleve_id = v_eleve
             order by a.jour desc, a.heure_debut desc
             limit 200) z), '[]');
end;
$$;

-- 6. Bulletin ------------------------------------------------------------------------------------------------
-- Heures d'absence, justifiées ou non, arrondies à l'heure ; null si la classe n'a fait aucun
-- appel sur la période. Un retard ne compte pas.
create or replace function public.heures_absence(p_trimestre_id uuid, p_inscription_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
    select round(sum(case when x.statut = 'absent'
                          then extract(epoch from a.heure_fin - a.heure_debut) / 3600 else 0 end))::integer
      from public.trimestre t
      join public.appel a on a.classe_id = t.classe_id and a.jour between t.date_debut and t.date_fin
      left join public.appel_absence x on x.appel_id = a.id and x.inscription_id = p_inscription_id
     where t.id = p_trimestre_id;
$$;

-- Comme 0045, plus les heures d'absence calculées.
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
        'heures_absence', coalesce(k.heures_absence, public.heures_absence(p_trimestre_id, e.inscription_id)))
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

-- Comme 0045, plus heures_saisies : la valeur du conseil, null si elle est calculée.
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
                       'distinction_choisie', k.distinction, 'heures_saisies', k.heures_absence)
                       order by x.contenu->'eleve'->>'nom', x.contenu->'eleve'->>'prenom', x.inscription_id)
              from public.contenu_bulletins(p_trimestre_id) x
              left join public.bulletin_conseil k
                on k.trimestre_id = p_trimestre_id and k.inscription_id = x.inscription_id), '[]') end);
end;
$$;

-- 7. Droits --------------------------------------------------------------------------------------------------
revoke all on function public.est_vie_scolaire(uuid) from public, anon, authenticated;
revoke all on function public.aujourdhui_ecole() from public, anon, authenticated;
revoke all on function public.exiger_appel(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.heures_absence(uuid, uuid) from public, anon, authenticated;
revoke all on function public.contenu_bulletins(uuid) from public, anon, authenticated;
revoke all on function public.lire_appel(uuid, date) from public, anon;
revoke all on function public.enregistrer_appel(uuid, uuid, date, time, time, jsonb) from public, anon;
revoke all on function public.supprimer_appel(uuid) from public, anon;
revoke all on function public.lister_absences(uuid, uuid, date, date) from public, anon;
revoke all on function public.justifier_absences(jsonb, boolean, text) from public, anon;
revoke all on function public.mes_absences(uuid) from public, anon;
revoke all on function public.lire_bulletins(uuid, uuid) from public, anon;
grant execute on function public.lire_appel(uuid, date) to authenticated;
grant execute on function public.enregistrer_appel(uuid, uuid, date, time, time, jsonb) to authenticated;
grant execute on function public.supprimer_appel(uuid) to authenticated;
grant execute on function public.lister_absences(uuid, uuid, date, date) to authenticated;
grant execute on function public.justifier_absences(jsonb, boolean, text) to authenticated;
grant execute on function public.mes_absences(uuid) to authenticated;
grant execute on function public.lire_bulletins(uuid, uuid) to authenticated;

commit;
