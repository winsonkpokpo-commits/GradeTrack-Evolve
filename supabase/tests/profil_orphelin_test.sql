-- Regression 0026 : reinscription apres suppression d'un compte Auth.
-- A executer apres 0026, de preference hors production.
-- Toutes les donnees sont fictives et annulees par le rollback final.
-- Succes : le script se termine sans erreur.
begin;

do $$
declare
    v_ancien constant uuid := 'd2600000-0000-4000-8000-000000000001';
    v_nouveau constant uuid := 'd2600000-0000-4000-8000-000000000002';
    v_protege constant uuid := 'd2600000-0000-4000-8000-000000000003';
    v_bloque constant uuid := 'd2600000-0000-4000-8000-000000000004';
    v_rattrape constant uuid := 'd2600000-0000-4000-8000-000000000005';
    v_admin constant uuid := 'd2600000-0000-4000-8000-000000000006';
begin
    -- 1. Un compte supprime du tableau de bord laisse un profil orphelin,
    --    qui ne bloque plus la reinscription avec la meme adresse.
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    values (v_ancien, 't26-reinscrit@test.local', now(), '{"nom":"Ancien","prenom":"Compte"}');
    insert into public.matiere (nom, eleve_id)
    select 'Matiere perso t26', e.id from public.eleve e where e.utilisateur_id = v_ancien;
    delete from auth.users where id = v_ancien;
    if not exists (select 1 from public.utilisateur where id = v_ancien) then
        raise exception 'precondition: le profil orphelin devrait subsister';
    end if;

    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    values (v_nouveau, 't26-reinscrit@test.local', now(), '{"nom":"Nouveau","prenom":"Compte"}');

    if not exists (
        select 1 from public.utilisateur
        where id = v_nouveau and role = 'eleve' and nom = 'Nouveau'
    ) then
        raise exception '1: le nouveau compte devrait avoir son profil';
    end if;
    if not exists (select 1 from public.eleve where utilisateur_id = v_nouveau) then
        raise exception '1: le nouveau compte devrait avoir sa fiche eleve';
    end if;
    if exists (select 1 from public.utilisateur where id = v_ancien) then
        raise exception '1: le profil orphelin devrait etre retire';
    end if;
    if exists (select 1 from public.matiere where nom = 'Matiere perso t26') then
        raise exception '1: les donnees personnelles de l''ancien compte devraient partir';
    end if;

    -- 2. Un profil orphelin encore reference est conserve ; le nouveau compte
    --    reste sans profil (et la creation du compte Auth n'echoue pas).
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    values (v_protege, 't26-protege@test.local', now(), '{}');
    insert into public.notification (utilisateur_id, message)
    values (v_protege, 'donnee qui reference le profil');
    delete from auth.users where id = v_protege;

    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    values (v_bloque, 't26-protege@test.local', now(), '{}');

    if not exists (select 1 from public.utilisateur where id = v_protege) then
        raise exception '2: un profil orphelin reference doit etre conserve';
    end if;
    if exists (select 1 from public.utilisateur where id = v_bloque) then
        raise exception '2: aucun profil ne doit remplacer un profil reference';
    end if;

    -- 3. Rattrapage : un compte Auth sans profil est provisionne a nouveau,
    --    et l'intention admin est retrouvee.
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    values
        (v_rattrape, 't26-rattrape@test.local', now(), '{"full_name":"Ada Lovelace"}'),
        (v_admin, 't26-admin@test.local', now(), '{"type_compte":"admin_etablissement"}');
    delete from public.utilisateur where id in (v_rattrape, v_admin);

    if not public.provisionner_profil_utilisateur(v_rattrape) then
        raise exception '3: le rattrapage devrait reussir';
    end if;
    if not exists (
        select 1 from public.utilisateur
        where id = v_rattrape and prenom = 'Ada' and nom = 'Lovelace'
    ) then
        raise exception '3: le profil rattrape devrait reprendre le nom Google';
    end if;
    perform public.provisionner_profil_utilisateur(v_admin);
    if not exists (
        select 1 from public.admin_etablissement_onboarding where utilisateur_id = v_admin
    ) then
        raise exception '3: l''intention admin devrait etre conservee';
    end if;

    -- 4. Les fonctions internes ne sont pas appelables par les clients.
    if has_function_privilege('authenticated', 'public.retirer_profil_orphelin(text)', 'execute')
       or has_function_privilege('anon', 'public.retirer_profil_orphelin(text)', 'execute')
       or has_function_privilege('authenticated', 'public.provisionner_profil_utilisateur(uuid)', 'execute')
       or has_function_privilege('anon', 'public.provisionner_profil_utilisateur(uuid)', 'execute') then
        raise exception '4: les fonctions de provisionnement doivent rester internes';
    end if;

    raise notice 'profil_orphelin_test: OK';
end;
$$;

rollback;
