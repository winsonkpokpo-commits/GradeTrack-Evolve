-- =============================================================================
-- 0036 — Établissement béninois (E1, première tranche)
--
-- * Profil d'établissement : pays « Bénin » par défaut, département, commune
--   et calendrier (trimestres dans le privé, semestres dans le public).
-- * Série de la classe (A1, A2, B, C, D…), à côté de son niveau.
-- * Catalogue : Économie familiale et sociale, Conduite ; la physique-chimie
--   prend son nom béninois (Physique, Chimie et Technologie).
-- * Modification du profil par l'admin de l'établissement, via une fonction
--   qui ne touche que les champs du profil (la politique UPDATE reste
--   réservée à l'admin système).
-- * Création d'établissement : calendrier, département, commune et série de
--   la première classe.
--
-- Rejouable. Aucune politique RLS modifiée.
-- =============================================================================

-- 1. Profil d'établissement -----------------------------------------------------
alter table public.etablissement alter column pays set default 'Bénin';
-- Données de pré-bêta synthétiques : les établissements créés avec l'ancienne
-- valeur par défaut sont au Bénin.
update public.etablissement set pays = 'Bénin' where pays = 'France';

alter table public.etablissement
    add column if not exists departement text,
    add column if not exists commune text,
    add column if not exists calendrier text not null default 'trimestre';

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'etablissement_calendrier_valide'
          and conrelid = 'public.etablissement'::regclass
    ) then
        alter table public.etablissement
            add constraint etablissement_calendrier_valide
            check (calendrier in ('trimestre', 'semestre'));
    end if;
    if not exists (
        select 1 from pg_constraint
        where conname = 'etablissement_lieu_longueur'
          and conrelid = 'public.etablissement'::regclass
    ) then
        alter table public.etablissement
            add constraint etablissement_lieu_longueur
            check (
                char_length(coalesce(departement, '')) <= 80
                and char_length(coalesce(commune, '')) <= 80
            );
    end if;
end;
$$;

comment on column public.etablissement.calendrier is
    'Découpage de l''année : trimestre (privé) ou semestre (public).';

-- 2. Série de la classe -----------------------------------------------------------
alter table public.classe add column if not exists serie text;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'classe_serie_longueur'
          and conrelid = 'public.classe'::regclass
    ) then
        alter table public.classe
            add constraint classe_serie_longueur
            check (serie is null or char_length(serie) between 1 and 10);
    end if;
end;
$$;

comment on column public.classe.serie is
    'Série du second cycle (A1, A2, B, C, D…) ; vide au premier cycle.';

-- 3. Catalogue des matières ---------------------------------------------------------
insert into public.matiere (nom, code, description)
values
    ('Économie familiale et sociale', 'EFS', 'Matière générale'),
    ('Conduite', 'CON', 'Note de conduite donnée par l''établissement')
on conflict (code) do nothing;

update public.matiere
   set nom = 'Physique, Chimie et Technologie'
 where code = 'PHC'
   and eleve_id is null
   and nom = 'Physique-Chimie';

-- 4. Établissements administrés, avec leur profil -----------------------------------
drop function if exists public.lister_etablissements_admin();

create function public.lister_etablissements_admin()
returns table (
    id uuid,
    nom text,
    ville text,
    type_etablissement text,
    pays text,
    departement text,
    commune text,
    calendrier text
)
language sql
stable
security definer
set search_path = ''
as $$
    select e.id, e.nom, e.ville, e.type_etablissement,
           e.pays, e.departement, e.commune, e.calendrier
    from public.etablissement e
    where auth.uid() is not null
      and public.is_establishment_admin(e.id)
    order by e.nom, e.ville;
$$;

revoke all on function public.lister_etablissements_admin() from public, anon;
grant execute on function public.lister_etablissements_admin() to authenticated;

-- 5. Modifier le profil (admin de l'établissement) ----------------------------------
create or replace function public.modifier_profil_etablissement(
    p_etablissement_id uuid,
    p_nom text,
    p_ville text,
    p_type_etablissement text,
    p_departement text,
    p_commune text,
    p_calendrier text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if not public.is_establishment_admin(p_etablissement_id) then
        raise exception 'Seul un administrateur de l''établissement peut modifier son profil.'
            using errcode = '42501';
    end if;
    if char_length(btrim(coalesce(p_nom, ''))) not between 2 and 160
       or char_length(btrim(coalesce(p_ville, ''))) not between 2 and 120
       or char_length(btrim(coalesce(p_type_etablissement, ''))) not between 2 and 40
       or char_length(btrim(coalesce(p_departement, ''))) > 80
       or char_length(btrim(coalesce(p_commune, ''))) > 80
       or coalesce(p_calendrier, '') not in ('trimestre', 'semestre')
    then
        raise exception 'Les informations du profil sont invalides.' using errcode = '22023';
    end if;

    update public.etablissement
       set nom = btrim(p_nom),
           ville = btrim(p_ville),
           type_etablissement = btrim(p_type_etablissement),
           departement = nullif(btrim(coalesce(p_departement, '')), ''),
           commune = nullif(btrim(coalesce(p_commune, '')), ''),
           calendrier = p_calendrier
     where id = p_etablissement_id;

    if not found then
        raise exception 'Établissement introuvable.' using errcode = 'P0002';
    end if;
end;
$$;

revoke all on function public.modifier_profil_etablissement(uuid, text, text, text, text, text, text)
    from public, anon;
grant execute on function public.modifier_profil_etablissement(uuid, text, text, text, text, text, text)
    to authenticated;

-- 6. Création d'établissement : calendrier, lieu et série ------------------------------
-- Les nouveaux paramètres ont des valeurs par défaut : les appels existants
-- (six paramètres nommés) restent valides.
drop function if exists public.finaliser_creation_etablissement(text, text, text, text, text, text);

create or replace function public.finaliser_creation_etablissement(
    p_nom text,
    p_ville text,
    p_type_etablissement text,
    p_nom_classe text,
    p_niveau_classe text,
    p_annee_scolaire text default null,
    p_calendrier text default 'trimestre',
    p_departement text default null,
    p_commune text default null,
    p_serie_classe text default null
)
returns table (etablissement_id uuid, classe_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_etablissement_id uuid;
    v_classe_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if not exists (
        select 1 from auth.users u
        where u.id = auth.uid()
          and u.email_confirmed_at is not null
    ) then
        raise exception 'Confirmez votre adresse e-mail avant de créer un établissement.'
            using errcode = '42501';
    end if;
    if not exists (
        select 1 from public.admin_etablissement_onboarding o
        where o.utilisateur_id = auth.uid()
    ) then
        raise exception 'Aucune inscription admin en attente.' using errcode = '42501';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Ce compte a déjà un rôle scolaire actif.' using errcode = '42501';
    end if;
    if char_length(btrim(coalesce(p_nom, ''))) not between 2 and 160
       or char_length(btrim(coalesce(p_ville, ''))) not between 2 and 120
       or char_length(btrim(coalesce(p_type_etablissement, ''))) not between 2 and 40
       or char_length(btrim(coalesce(p_nom_classe, ''))) not between 1 and 80
       or char_length(btrim(coalesce(p_niveau_classe, ''))) not between 1 and 80
       or (p_annee_scolaire is not null and char_length(btrim(p_annee_scolaire)) > 20)
       or coalesce(p_calendrier, 'trimestre') not in ('trimestre', 'semestre')
       or char_length(btrim(coalesce(p_departement, ''))) > 80
       or char_length(btrim(coalesce(p_commune, ''))) > 80
       or char_length(btrim(coalesce(p_serie_classe, ''))) > 10
    then
        raise exception 'Les informations de l’établissement et de la première classe sont invalides.'
            using errcode = '22023';
    end if;

    insert into public.etablissement (
        nom, ville, type_etablissement, admin_utilisateur_id,
        calendrier, departement, commune
    )
    values (
        btrim(p_nom), btrim(p_ville), btrim(p_type_etablissement), auth.uid(),
        coalesce(p_calendrier, 'trimestre'),
        nullif(btrim(coalesce(p_departement, '')), ''),
        nullif(btrim(coalesce(p_commune, '')), '')
    )
    returning id into v_etablissement_id;

    insert into public.admin_etablissement_membre (
        etablissement_id, utilisateur_id, approuve_par_utilisateur_id
    )
    values (v_etablissement_id, auth.uid(), auth.uid());

    insert into public.classe (
        etablissement_id, nom, niveau, annee_scolaire, serie
    )
    values (
        v_etablissement_id, btrim(p_nom_classe), btrim(p_niveau_classe),
        nullif(btrim(coalesce(p_annee_scolaire, '')), ''),
        nullif(btrim(coalesce(p_serie_classe, '')), '')
    )
    returning id into v_classe_id;

    update public.utilisateur
       set role = 'admin_etablissement'::public.role_utilisateur
     where id = auth.uid();
    delete from public.admin_etablissement_onboarding
     where utilisateur_id = auth.uid();

    return query select v_etablissement_id, v_classe_id;
end;
$$;

revoke all on function public.finaliser_creation_etablissement(
    text, text, text, text, text, text, text, text, text, text
) from public, anon;
grant execute on function public.finaliser_creation_etablissement(
    text, text, text, text, text, text, text, text, text, text
) to authenticated;
