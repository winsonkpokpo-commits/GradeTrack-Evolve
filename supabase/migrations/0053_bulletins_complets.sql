-- =============================================================================
-- 0053 — Bulletins complets : logo, photo, matricule, moyennes par groupe
--
-- * Le matricule vit sur la liste de la classe, avec la date de naissance : il s'importe
--   avec elle, suit l'élève d'une année à l'autre et se fige dans le bulletin clôturé.
-- * Logo et photo sont de petites images réduites par le navigateur, gardées à part et
--   lues seulement quand on affiche un bulletin ou les fiches. Elles partent avec l'école
--   ou avec la liaison de l'élève (suppression de compte comprise).
-- * Groupes : littéraires, scientifiques, autres. Un bulletin déjà clôturé ne change pas.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

alter table public.liste_eleve add column if not exists matricule text;
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'liste_eleve_matricule_valide'
                      and conrelid = 'public.liste_eleve'::regclass) then
        alter table public.liste_eleve add constraint liste_eleve_matricule_valide
            check (char_length(btrim(matricule)) between 1 and 30);
    end if;
end;
$$;
create unique index if not exists liste_eleve_matricule_unique
    on public.liste_eleve (classe_id, lower(matricule)) where matricule is not null;

-- Ni SVG ni adresse extérieure : une image matricielle, en texte.
create or replace function public.image_valide(p_image text, p_maximum integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select char_length(p_image) <= p_maximum
       and p_image ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$';
$$;

create table if not exists public.logo_etablissement (
    etablissement_id uuid primary key references public.etablissement (id) on delete cascade,
    image text not null check (public.image_valide(image, 120000)),
    updated_at timestamptz not null default now()
);
create table if not exists public.photo_eleve (
    liaison_id uuid primary key references public.liaison_eleve_etablissement (id) on delete cascade,
    image text not null check (public.image_valide(image, 60000)),
    updated_at timestamptz not null default now()
);
comment on table public.photo_eleve is 'Photo d''un élève pour une école : effacée avec sa liaison.';
alter table public.logo_etablissement enable row level security;
alter table public.photo_eleve enable row level security;
revoke all on table public.logo_etablissement, public.photo_eleve from public, anon, authenticated;

create or replace function public.groupe_matiere(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
    select case when p_code in ('FRA', 'ANG', 'LV2', 'HGE', 'PHI') then 'litteraires'
                when p_code in ('MAT', 'PHC', 'SVT') then 'scientifiques'
                else 'autres' end;
$$;
create or replace function public.ordre_groupe(p_groupe text)
returns integer
language sql
immutable
set search_path = ''
as $$ select case p_groupe when 'litteraires' then 1 when 'scientifiques' then 2 else 3 end; $$;

-- 1. Liste de la classe : le matricule s'importe et suit l'élève ------------------------------------
create or replace function public.inscription_suivre_liste()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_avant record;
    v_matricule text;
begin
    if new.statut <> 'actif' then
        return null;
    end if;
    -- Passage d'année : la ligne de la classe close suit l'élève.
    select s.nom, s.prenom, s.date_naissance, s.matricule into v_avant
      from public.liste_eleve s
      join public.inscription_eleve_classe i on i.id = s.inscription_id
      join public.classe c on c.id = s.classe_id and c.annee_close
     where i.liaison_id = new.liaison_id
     order by c.annee_scolaire desc
     limit 1;
    -- Matricule déjà sur la nouvelle liste : il y reste, sans bloquer le passage.
    if v_avant.matricule is not null and not exists (
        select 1 from public.liste_eleve d
         where d.classe_id = new.classe_id and lower(d.matricule) = lower(v_avant.matricule)) then
        v_matricule := v_avant.matricule;
    end if;
    if public.rattacher_liste_auto(new.id) then
        update public.liste_eleve d set matricule = v_matricule
         where d.inscription_id = new.id and d.matricule is null and v_matricule is not null;
    elsif v_avant.nom is not null
          and not exists (select 1 from public.liste_eleve d where d.inscription_id = new.id) then
        insert into public.liste_eleve (classe_id, nom, prenom, date_naissance, matricule, inscription_id)
        values (new.classe_id, v_avant.nom, v_avant.prenom, v_avant.date_naissance, v_matricule, new.id);
    end if;
    return null;
end;
$$;

create or replace function public.importer_liste_classe(p_classe_id uuid, p_eleves jsonb)
returns table (ajoutes integer, doublons integer, rattaches integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_ligne record;
    v_inscription uuid;
    v_memes uuid[];
begin
    perform public.exiger_gestion_liste(p_classe_id);
    perform 1 from public.classe c where c.id = p_classe_id for update;
    if jsonb_typeof(p_eleves) is distinct from 'array'
       or jsonb_array_length(p_eleves) not between 1 and 200 then
        raise exception 'Liste invalide.' using errcode = 'PT422', detail = 'liste_invalide';
    end if;
    ajoutes := 0;
    doublons := 0;
    rattaches := 0;
    for v_ligne in
        select btrim(x.nom) as nom, btrim(x.prenom) as prenom, x.date_naissance,
               nullif(btrim(x.matricule), '') as matricule
          from jsonb_to_recordset(p_eleves) as x(nom text, prenom text, date_naissance date, matricule text)
    loop
        if char_length(coalesce(v_ligne.nom, '')) not between 1 and 80
           or char_length(coalesce(v_ligne.prenom, '')) not between 1 and 80
           or char_length(v_ligne.matricule) > 30
           or v_ligne.date_naissance not between '1950-01-01' and current_date then
            raise exception 'Ligne invalide.' using errcode = 'PT422', detail = 'liste_invalide';
        end if;
        if exists (select 1 from public.liste_eleve s
                    where s.classe_id = p_classe_id and lower(s.matricule) = lower(v_ligne.matricule)) then
            doublons := doublons + 1;
            continue;
        end if;
        -- Même nom : doublon, sauf deux matricules ou deux dates de naissance différents (homonymes).
        select array_agg(s.id) into v_memes
          from public.liste_eleve s
         where s.classe_id = p_classe_id
           and public.cle_nom_eleve(s.nom, s.prenom) = public.cle_nom_eleve(v_ligne.nom, v_ligne.prenom)
           and (s.matricule is null or v_ligne.matricule is null)
           and (s.date_naissance is null or v_ligne.date_naissance is null
                or s.date_naissance = v_ligne.date_naissance);
        if v_memes is not null then
            doublons := doublons + 1;
            -- Une liste déjà importée se complète en la collant de nouveau avec les matricules.
            if cardinality(v_memes) = 1 then
                update public.liste_eleve s
                   set matricule = coalesce(s.matricule, v_ligne.matricule),
                       date_naissance = coalesce(s.date_naissance, v_ligne.date_naissance)
                 where s.id = v_memes[1];
            end if;
        else
            insert into public.liste_eleve (classe_id, nom, prenom, date_naissance, matricule)
            values (p_classe_id, v_ligne.nom, v_ligne.prenom, v_ligne.date_naissance, v_ligne.matricule);
            ajoutes := ajoutes + 1;
        end if;
    end loop;
    for v_inscription in
        select i.id from public.inscription_eleve_classe i
         where i.classe_id = p_classe_id and i.statut = 'actif'
    loop
        if public.rattacher_liste_auto(v_inscription) then
            rattaches := rattaches + 1;
        end if;
    end loop;
    return next;
end;
$$;

-- 2. Écrire --------------------------------------------------------------------------------------------
-- Classe d'une inscription en cours, si le compte peut gérer sa liste.
create or replace function public.exiger_fiche_eleve(p_inscription_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_classe uuid;
begin
    select i.classe_id into v_classe from public.inscription_eleve_classe i
     where i.id = p_inscription_id and i.statut = 'actif';
    perform public.exiger_gestion_liste(v_classe);
    return v_classe;
end;
$$;

create or replace function public.enregistrer_matricule(p_inscription_id uuid, p_matricule text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid := public.exiger_fiche_eleve(p_inscription_id);
    v_matricule text := nullif(btrim(p_matricule), '');
begin
    if char_length(v_matricule) > 30 then
        raise exception 'Matricule trop long.' using errcode = 'PT422', detail = 'matricule_invalide';
    end if;
    update public.liste_eleve s set matricule = v_matricule where s.inscription_id = p_inscription_id;
    if not found and v_matricule is not null then
        -- L'élève n'est pas encore sur la liste : il y entre avec le nom de son compte.
        insert into public.liste_eleve (classe_id, nom, prenom, matricule, inscription_id)
        select v_classe, left(coalesce(nullif(btrim(u.nom), ''), 'Élève'), 80),
               left(coalesce(nullif(btrim(u.prenom), ''), 'Élève'), 80), v_matricule, i.id
          from public.inscription_eleve_classe i
          join public.liaison_eleve_etablissement l on l.id = i.liaison_id
          join public.eleve e on e.id = l.eleve_id
          join public.utilisateur u on u.id = e.utilisateur_id
         where i.id = p_inscription_id;
    end if;
exception when unique_violation then
    raise exception 'Matricule déjà pris.' using errcode = 'PT409', detail = 'matricule_deja_pris';
end;
$$;

-- Image vide : la photo est retirée.
create or replace function public.enregistrer_photo(p_inscription_id uuid, p_image text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_liaison uuid;
begin
    perform public.exiger_fiche_eleve(p_inscription_id);
    select i.liaison_id into v_liaison from public.inscription_eleve_classe i where i.id = p_inscription_id;
    if p_image is null then
        delete from public.photo_eleve p where p.liaison_id = v_liaison;
        return;
    end if;
    insert into public.photo_eleve (liaison_id, image) values (v_liaison, p_image)
    on conflict (liaison_id) do update set image = excluded.image, updated_at = now();
exception when check_violation then
    raise exception 'Image invalide.' using errcode = 'PT422', detail = 'image_invalide';
end;
$$;

create or replace function public.enregistrer_logo(p_etablissement_id uuid, p_image text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if coalesce(public.ma_fonction_etablissement(p_etablissement_id), '') not in ('directeur', 'censeur') then
        raise exception 'Réservé au directeur et au censeur.'
            using errcode = 'PT403', detail = 'logo_reserve';
    end if;
    if p_image is null then
        delete from public.logo_etablissement l where l.etablissement_id = p_etablissement_id;
        return;
    end if;
    insert into public.logo_etablissement (etablissement_id, image) values (p_etablissement_id, p_image)
    on conflict (etablissement_id) do update set image = excluded.image, updated_at = now();
exception when check_violation then
    raise exception 'Image invalide.' using errcode = 'PT422', detail = 'image_invalide';
end;
$$;

-- 3. Lire ------------------------------------------------------------------------------------------------
create or replace function public.lire_fiches_classe(p_classe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or public.can_manage_class(p_classe_id) is not true then
        raise exception 'Classe non gérée.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return jsonb_build_object(
        'peut_gerer', public.peut_valider_entree_classe(p_classe_id) is true
                      and not (select c.annee_close from public.classe c where c.id = p_classe_id),
        'logo', (select g.image from public.logo_etablissement g
                   join public.classe c on c.etablissement_id = g.etablissement_id where c.id = p_classe_id),
        'eleves', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'inscription_id', e.inscription_id, 'nom', e.nom, 'prenom', e.prenom, 'actif', e.actif,
                       'matricule', (select max(s.matricule) from public.liste_eleve s
                                      where s.inscription_id = e.inscription_id),
                       'photo', p.image) order by e.nom, e.prenom, e.inscription_id)
              from public.eleves_de_classe(p_classe_id) e
              join public.inscription_eleve_classe i on i.id = e.inscription_id
              left join public.photo_eleve p on p.liaison_id = i.liaison_id), '[]'));
end;
$$;

-- Logo d'une école, pour sa direction.
create or replace function public.lire_logo(p_etablissement_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if public.ma_fonction_etablissement(p_etablissement_id) is null then
        raise exception 'Réservé à la direction.' using errcode = 'PT403', detail = 'logo_reserve';
    end if;
    return jsonb_build_object('image',
        (select g.image from public.logo_etablissement g where g.etablissement_id = p_etablissement_id));
end;
$$;

-- Logo et photo des bulletins publiés : pour l'élève, ou un parent.
create or replace function public.images_mes_bulletins(p_eleve_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    return (
        with publies as (
            select b.id, i.etablissement_id, i.liaison_id
              from public.mes_bulletins(p_eleve_id) m
              join public.bulletin b on b.id = m.id
              join public.inscription_eleve_classe i on i.id = b.inscription_id
        )
        select jsonb_build_object(
            'bulletins', coalesce((select jsonb_object_agg(p.id, p.etablissement_id) from publies p), '{}'),
            'logos', coalesce((select jsonb_object_agg(g.etablissement_id, g.image) from public.logo_etablissement g
                                where g.etablissement_id in (select p.etablissement_id from publies p)), '{}'),
            'photos', coalesce((select jsonb_object_agg(x.etablissement_id, x.image) from (
                select distinct on (p.etablissement_id) p.etablissement_id, f.image
                  from publies p join public.photo_eleve f on f.liaison_id = p.liaison_id
                 order by p.etablissement_id, f.updated_at desc) x), '{}')));
end;
$$;

-- 4. Le contenu d'un bulletin : matricule et groupes ---------------------------------------------------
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
    -- Moyenne de chaque groupe, pondérée par les coefficients.
    groupes as materialized (
        select x.inscription_id,
               jsonb_agg(jsonb_build_object('groupe', x.groupe, 'coefficients', x.coefficients,
                                            'moyenne', x.points / x.coefficients) order by x.ordre) as liste
          from (
            select o.inscription_id, public.groupe_matiere(m.code) as groupe,
                   min(public.ordre_groupe(public.groupe_matiere(m.code))) as ordre,
                   sum(o.coefficient) as coefficients, sum(o.coefficient * o.moyenne) as points
              from du_bulletin o
              join public.matiere m on m.id = o.matiere_id
             where o.moyenne is not null
             group by 1, 2) x
         group by x.inscription_id
    ),
    lignes as materialized (
        select o.inscription_id,
               jsonb_agg(jsonb_build_object(
                   'matiere_id', o.matiere_id, 'nom', m.nom, 'groupe', public.groupe_matiere(m.code), 'coefficient', o.coefficient,
                   'interrogations', o.interrogations, 'devoirs', coalesce(to_jsonb(o.devoirs), '[]'),
                   'composition', o.composition, 'moyenne', o.moyenne, 'rang', o.place,
                   'ex_aequo', o.ex_aequo, 'etat', o.etat,
                   'min', x.min, 'max', x.max, 'moyenne_classe', x.moyenne, 'professeur', pr.nom,
                   'appreciation', coalesce(a.texte, public.appreciation_auto(o.moyenne)),
                   'appreciation_saisie', a.texte)
                   order by public.ordre_groupe(public.groupe_matiere(m.code)), m.nom) as matieres,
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
            'matricule', (select max(le.matricule) from public.liste_eleve le
                           where le.inscription_id = e.inscription_id),
            'date_naissance', (select max(le.date_naissance) from public.liste_eleve le
                                where le.inscription_id = e.inscription_id)),
        'matieres', coalesce(l.matieres, '[]'),
        'groupes', coalesce(gr.liste, '[]'),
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
      left join groupes gr on gr.inscription_id = e.inscription_id
      left join bilans b on b.inscription_id = e.inscription_id
      left join generales g on g.inscription_id = e.inscription_id and g.rang = c.rang
      left join generales an on an.inscription_id = e.inscription_id and an.rang = 0
      left join public.bulletin_conseil k
        on k.trimestre_id = p_trimestre_id and k.inscription_id = e.inscription_id;
$$;

revoke all on function public.contenu_bulletins(uuid) from public, anon, authenticated;
revoke all on function public.inscription_suivre_liste() from public, anon, authenticated;
revoke all on function public.exiger_fiche_eleve(uuid) from public, anon, authenticated;
revoke all on function public.importer_liste_classe(uuid, jsonb) from public, anon;
revoke all on function public.enregistrer_matricule(uuid, text) from public, anon;
revoke all on function public.enregistrer_photo(uuid, text) from public, anon;
revoke all on function public.enregistrer_logo(uuid, text) from public, anon;
revoke all on function public.lire_fiches_classe(uuid) from public, anon;
revoke all on function public.lire_logo(uuid) from public, anon;
revoke all on function public.images_mes_bulletins(uuid) from public, anon;
grant execute on function public.importer_liste_classe(uuid, jsonb) to authenticated;
grant execute on function public.enregistrer_matricule(uuid, text) to authenticated;
grant execute on function public.enregistrer_photo(uuid, text) to authenticated;
grant execute on function public.enregistrer_logo(uuid, text) to authenticated;
grant execute on function public.lire_fiches_classe(uuid) to authenticated;
grant execute on function public.lire_logo(uuid) to authenticated;
grant execute on function public.images_mes_bulletins(uuid) to authenticated;

commit;
