-- Regression 0036 : profil d'etablissement beninois, serie de classe, catalogue.
-- A executer apres 0036 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

--  01 futur admin A (intention admin a l'inscription), 02 autre compte B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d3600000-0000-4000-8000-000000000001', 't36-a@test.local', now(),
     '{"type_compte":"admin_etablissement"}'),
    ('d3600000-0000-4000-8000-000000000002', 't36-b@test.local', now(), '{}');

-- Catalogue : EFS et Conduite presents, PCT renommee.
do $$
begin
    if not exists (select 1 from public.matiere where code = 'EFS' and eleve_id is null) then
        raise exception '1 : EFS absente du catalogue.';
    end if;
    if not exists (select 1 from public.matiere where code = 'CON' and eleve_id is null) then
        raise exception '1 : Conduite absente du catalogue.';
    end if;
    if exists (select 1 from public.matiere where code = 'PHC' and nom = 'Physique-Chimie') then
        raise exception '1 : la physique-chimie garde son ancien nom.';
    end if;
end;
$$;

set local role authenticated;

do $$
declare
    v_etablissement uuid;
    v_classe uuid;
    v_ligne record;
    v_refuse boolean;
begin
    -- 2 : A cree son etablissement en semestres, premiere classe 2nde C.
    perform set_config('request.jwt.claims',
        '{"sub":"d3600000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    select r.etablissement_id, r.classe_id into v_etablissement, v_classe
      from public.finaliser_creation_etablissement(
        p_nom => 'Lycee Test', p_ville => 'Abomey-Calavi', p_type_etablissement => 'lycee',
        p_nom_classe => '2nde C1', p_niveau_classe => '2nde', p_annee_scolaire => '2026-2027',
        p_calendrier => 'semestre', p_departement => 'Atlantique', p_commune => 'Abomey-Calavi',
        p_serie_classe => 'C') r;
    perform set_config('t36.etab', v_etablissement::text, true);

    select * into v_ligne from public.lister_etablissements_admin() l where l.id = v_etablissement;
    if v_ligne.calendrier <> 'semestre' or v_ligne.pays <> 'Bénin'
       or v_ligne.departement <> 'Atlantique' or v_ligne.commune <> 'Abomey-Calavi' then
        raise exception '2 : profil cree incorrect (%, %, %, %).',
            v_ligne.calendrier, v_ligne.pays, v_ligne.departement, v_ligne.commune;
    end if;
    if (select serie from public.classe where id = v_classe) is distinct from 'C' then
        raise exception '2 : la serie de la premiere classe est perdue.';
    end if;

    -- 3 : A modifie le profil.
    perform public.modifier_profil_etablissement(
        v_etablissement, 'Lycee Test 2', 'Cotonou', 'complexe_scolaire', '', 'Cotonou', 'trimestre');
    select * into v_ligne from public.lister_etablissements_admin() l where l.id = v_etablissement;
    if v_ligne.nom <> 'Lycee Test 2' or v_ligne.calendrier <> 'trimestre'
       or v_ligne.departement is not null then
        raise exception '3 : modification du profil incorrecte.';
    end if;

    -- 4 : calendrier invalide refuse.
    v_refuse := false;
    begin
        perform public.modifier_profil_etablissement(
            v_etablissement, 'Lycee Test 2', 'Cotonou', 'lycee', null, null, 'annuel');
    exception when sqlstate '22023' then v_refuse := true;
    end;
    if not v_refuse then
        raise exception '4 : un calendrier invalide est accepte.';
    end if;

    -- 5 : B ne peut ni modifier le profil ni voir l'etablissement.
    perform set_config('request.jwt.claims',
        '{"sub":"d3600000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    v_refuse := false;
    begin
        perform public.modifier_profil_etablissement(
            v_etablissement, 'Pirate', 'Cotonou', 'lycee', null, null, 'trimestre');
    exception when sqlstate '42501' then v_refuse := true;
    end;
    if not v_refuse then
        raise exception '5 : un autre compte modifie le profil.';
    end if;
    if exists (select 1 from public.lister_etablissements_admin()) then
        raise exception '5 : un autre compte voit l''etablissement administre.';
    end if;
end;
$$;

reset role;

-- 6 : le profil n'a pas ete touche par B, et anon ne peut pas appeler la fonction.
do $$
begin
    if (select nom from public.etablissement where id = current_setting('t36.etab')::uuid)
       <> 'Lycee Test 2' then
        raise exception '6 : le profil a ete modifie par un autre compte.';
    end if;
    if has_function_privilege('anon',
        'public.modifier_profil_etablissement(uuid, text, text, text, text, text, text)', 'execute') then
        raise exception '6 : anon peut modifier un profil.';
    end if;
end;
$$;

rollback;
