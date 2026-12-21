-- Regression 0023 : aucun compte ne peut elever son role ni reattribuer un
-- professeur. A executer apres 0023, de preference hors production.
-- Toutes les donnees sont fictives et annulees par le rollback final.
-- Succes : le script se termine sans erreur.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
    ('d2300000-0000-4000-8000-000000000001', 't23-eleve@test.local', '{}'),
    ('d2300000-0000-4000-8000-000000000002', 't23-prof-a@test.local', '{}'),
    ('d2300000-0000-4000-8000-000000000003', 't23-prof-b@test.local', '{}'),
    ('d2300000-0000-4000-8000-000000000004', 't23-admin@test.local', '{}');
update public.utilisateur set role = 'professeur'
 where id in ('d2300000-0000-4000-8000-000000000002', 'd2300000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'admin_etablissement'
 where id = 'd2300000-0000-4000-8000-000000000004';
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id)
values ('d2310000-0000-4000-8000-000000000001', 'Ecole T23', 'Ville', 'college',
        'd2300000-0000-4000-8000-000000000004');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d2320000-0000-4000-8000-000000000002', 'd2300000-0000-4000-8000-000000000002', 'd2310000-0000-4000-8000-000000000001'),
    ('d2320000-0000-4000-8000-000000000003', 'd2300000-0000-4000-8000-000000000003', 'd2310000-0000-4000-8000-000000000001');

set local role authenticated;

do $$
declare
    v_requete text;
    v_refusee boolean;
    v_lignes integer;
begin
    -- Eleve
    perform set_config('request.jwt.claims',
        '{"sub":"d2300000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    foreach v_requete in array array[
        'update public.utilisateur set role = ''admin_systeme'' where id = auth.uid()',
        'update public.utilisateur set email = ''autre@test.local'' where id = auth.uid()',
        'delete from public.utilisateur where id = auth.uid()',
        'insert into public.utilisateur (id, email, nom, prenom, role) values (gen_random_uuid(), ''x@test.local'', ''x'', ''x'', ''admin_systeme'')',
        'update public.eleve set utilisateur_id = ''d2300000-0000-4000-8000-000000000002'' where utilisateur_id = auth.uid()',
        'delete from public.eleve where utilisateur_id = auth.uid()'
    ] loop
        v_refusee := false;
        begin
            execute v_requete;
        exception when insufficient_privilege then
            v_refusee := true;
        end;
        if not v_refusee then
            raise exception 'Requete non refusee pour un eleve : %', v_requete;
        end if;
    end loop;

    update public.utilisateur set nom = 'Nouveau' where id = auth.uid();
    get diagnostics v_lignes = row_count;
    if v_lignes <> 1 then
        raise exception 'L''utilisateur doit pouvoir modifier son nom.';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Le role de l''eleve a change.';
    end if;

    -- Professeur A contre la fiche du professeur B
    perform set_config('request.jwt.claims',
        '{"sub":"d2300000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    foreach v_requete in array array[
        'update public.professeur set utilisateur_id = ''d2300000-0000-4000-8000-000000000001'' where id = ''d2320000-0000-4000-8000-000000000003''',
        'insert into public.professeur (utilisateur_id, etablissement_id) values (''d2300000-0000-4000-8000-000000000001'', ''d2310000-0000-4000-8000-000000000001'')'
    ] loop
        v_refusee := false;
        begin
            execute v_requete;
        exception when insufficient_privilege then
            v_refusee := true;
        end;
        if not v_refusee then
            raise exception 'Requete non refusee pour un professeur : %', v_requete;
        end if;
    end loop;
    delete from public.professeur where id = 'd2320000-0000-4000-8000-000000000003';
    get diagnostics v_lignes = row_count;
    if v_lignes <> 0 then
        raise exception 'Un professeur ne doit pas pouvoir retirer un collegue.';
    end if;

    -- L'administration de l'etablissement garde le droit de retrait
    perform set_config('request.jwt.claims',
        '{"sub":"d2300000-0000-4000-8000-000000000004","role":"authenticated"}', true);
    delete from public.professeur where id = 'd2320000-0000-4000-8000-000000000003';
    get diagnostics v_lignes = row_count;
    if v_lignes <> 1 then
        raise exception 'L''admin de l''etablissement doit pouvoir retirer un professeur.';
    end if;
end;
$$;

rollback;
