-- Regression 0059 : niveau de travail d'un carnet.
-- A executer apres 0059 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d5900000-0000-4000-8000-000000000001', 't59-a@test.local', now(), '{}'),
    ('d5900000-0000-4000-8000-000000000002', 't59-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_carnet uuid;
    v_nb integer;
    v_refuse boolean := false;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d5900000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    insert into public.carnet (eleve_id, titre) values (public.current_eleve_id(), 'Test 59')
        returning id into v_carnet;

    -- 1. Sans choix : null. L'eleve choisit, puis rend le choix.
    if (select niveau_travail from public.carnet where id = v_carnet) is not null then
        raise exception '1: niveau impose par defaut';
    end if;
    update public.carnet set niveau_travail = 'approfondir' where id = v_carnet;
    if (select niveau_travail from public.carnet where id = v_carnet) is distinct from 'approfondir' then
        raise exception '1: choix perdu';
    end if;
    update public.carnet set niveau_travail = null where id = v_carnet;

    -- 2. Une valeur inconnue est refusee.
    begin
        update public.carnet set niveau_travail = 'expert' where id = v_carnet;
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: valeur inconnue acceptee'; end if;

    -- 3. Un autre eleve ne change rien.
    perform set_config('request.jwt.claims',
        '{"sub":"d5900000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    update public.carnet set niveau_travail = 'bases' where id = v_carnet;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '3: carnet d''un autre eleve modifie'; end if;
end $$;

rollback;
