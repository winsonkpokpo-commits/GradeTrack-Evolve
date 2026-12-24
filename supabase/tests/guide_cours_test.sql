-- Regression 0054 : l'essentiel d'un cours reste prive et part avec sa source.
-- A executer apres 0054 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A, 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d5400000-0000-4000-8000-000000000001', 't54-a@test.local', now(), '{}'),
    ('d5400000-0000-4000-8000-000000000002', 't54-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_carnet uuid;
    v_source uuid;
    v_eleve_a uuid;
    v_nb integer;
    v_refuse boolean;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d5400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_eleve_a := public.current_eleve_id();
    insert into public.carnet (eleve_id, titre) values (v_eleve_a, 'PCT') returning id into v_carnet;
    v_source := public.ajouter_source_carnet(v_carnet, 'texte', 'Ohm', null, array['U = R x I']);

    -- 1. A enregistre puis remplace son guide.
    insert into public.carnet_guide (source_id, eleve_id, resume, points)
    values (v_source, v_eleve_a, 'U = R x I', '[{"texte":"Loi d''Ohm"}]');
    update public.carnet_guide set resume = 'Version 2', partiel = true where source_id = v_source;
    if (select resume from public.carnet_guide where source_id = v_source) is distinct from 'Version 2' then
        raise exception '1: guide non remplace';
    end if;

    -- 2. Formes refusees : resume vide, liste qui n'en est pas une, contenu enorme.
    v_refuse := false;
    begin
        update public.carnet_guide set resume = '  ' where source_id = v_source;
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: resume vide accepte'; end if;
    v_refuse := false;
    begin
        update public.carnet_guide set termes = '{"a":1}' where source_id = v_source;
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: termes hors liste acceptes'; end if;
    v_refuse := false;
    begin
        update public.carnet_guide set questions = jsonb_build_array(repeat('a', 31000)) where source_id = v_source;
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: contenu trop long accepte'; end if;

    -- 3. Le guide ne change ni de source ni de proprietaire.
    v_refuse := false;
    begin
        update public.carnet_guide set eleve_id = v_eleve_a where source_id = v_source;
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: proprietaire modifiable'; end if;

    -- 4. B ne voit, ne modifie, ne supprime et n'ajoute rien chez A.
    perform set_config('request.jwt.claims',
        '{"sub":"d5400000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.carnet_guide) then raise exception '4: B voit le guide de A'; end if;
    update public.carnet_guide set resume = 'B' where source_id = v_source;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '4: B modifie le guide de A'; end if;
    delete from public.carnet_guide where source_id = v_source;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '4: B supprime le guide de A'; end if;
    v_refuse := false;
    begin
        insert into public.carnet_guide (source_id, eleve_id, resume) values (v_source, v_eleve_a, 'B');
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: B ecrit au nom de A'; end if;
    v_refuse := false;
    begin
        insert into public.carnet_guide (source_id, eleve_id, resume)
        values (v_source, public.current_eleve_id(), 'B');
    exception when foreign_key_violation or unique_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: B ecrit sur une source de A'; end if;

    -- 5. Le guide part avec sa source.
    perform set_config('request.jwt.claims',
        '{"sub":"d5400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    if not exists (select 1 from public.carnet_guide where source_id = v_source) then
        raise exception '5: guide de A disparu trop tot';
    end if;
    delete from public.carnet_source where id = v_source;
    if exists (select 1 from public.carnet_guide) then raise exception '5: guide orphelin'; end if;
end;
$$;

reset role;

do $$
begin
    -- 6. Aucun acces anonyme.
    if has_table_privilege('anon', 'public.carnet_guide', 'select')
       or has_table_privilege('anon', 'public.carnet_guide', 'insert') then
        raise exception '6: acces anonyme aux guides';
    end if;
end;
$$;

rollback;
