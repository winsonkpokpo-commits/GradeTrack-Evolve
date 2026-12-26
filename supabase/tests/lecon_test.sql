-- Regression 0067 : la lecon pas a pas d'un cours reste privee et part avec sa source.
-- A executer apres 0067 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A, 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d6700000-0000-4000-8000-000000000001', 't67-a@test.local', now(), '{}'),
    ('d6700000-0000-4000-8000-000000000002', 't67-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_source uuid;
    v_carnet uuid;
    v_eleve_a uuid;
    v_nb integer;
    v_refuse boolean;
    v_mauvaise jsonb;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d6700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_eleve_a := public.current_eleve_id();
    insert into public.carnet (eleve_id, titre) values (v_eleve_a, 'PCT') returning id into v_carnet;
    v_source := public.ajouter_source_carnet(v_carnet, 'texte', 'Ohm', null, array['U = R x I']);

    -- 1. A enregistre puis remplace sa lecon.
    insert into public.carnet_lecon (source_id, eleve_id, niveau, etapes)
    values (v_source, v_eleve_a, 'bases', '[{"titre":"Tension","notions":[]}]');
    update public.carnet_lecon set etapes = '[{"titre":"V2","notions":[]}]', partiel = true where source_id = v_source;
    if (select etapes->0->>'titre' from public.carnet_lecon where source_id = v_source) is distinct from 'V2' then
        raise exception '1: lecon non remplacee';
    end if;

    -- 2. Formes refusees : pas une liste, liste vide, trop de etapes, contenu enorme.
    foreach v_mauvaise in array array[
        '{"a":1}'::jsonb, '[]'::jsonb,
        (select jsonb_agg(n) from generate_series(1, 11) n),
        jsonb_build_array(repeat('a', 61000))
    ] loop
        v_refuse := false;
        begin
            update public.carnet_lecon set etapes = v_mauvaise where source_id = v_source;
        exception when check_violation then v_refuse := true;
        end;
        if not v_refuse then raise exception '2: lecon mal formee acceptee : %', left(v_mauvaise::text, 40); end if;
    end loop;

    -- 2 bis. Le resultat tient dans le nombre d'etapes.
    update public.carnet_lecon set bonnes = 1 where source_id = v_source;
    v_refuse := false;
    begin
        update public.carnet_lecon set bonnes = 2 where source_id = v_source;
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '2 bis: resultat impossible accepte'; end if;

    -- 3. La lecon ne change pas de proprietaire.
    v_refuse := false;
    begin
        update public.carnet_lecon set eleve_id = v_eleve_a where source_id = v_source;
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: proprietaire modifiable'; end if;

    -- 4. B ne voit, ne modifie, ne supprime et n'ajoute rien chez A.
    perform set_config('request.jwt.claims',
        '{"sub":"d6700000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.carnet_lecon) then raise exception '4: B voit la lecon de A'; end if;
    update public.carnet_lecon set partiel = false where source_id = v_source;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '4: B modifie la lecon de A'; end if;
    delete from public.carnet_lecon where source_id = v_source;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '4: B supprime la lecon de A'; end if;
    v_refuse := false;
    begin
        insert into public.carnet_lecon (source_id, eleve_id, niveau, etapes) values (v_source, v_eleve_a, 'bases', '[1]');
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: B ecrit au nom de A'; end if;
    v_refuse := false;
    begin
        insert into public.carnet_lecon (source_id, eleve_id, niveau, etapes)
        values (v_source, public.current_eleve_id(), 'bases', '[1]');
    exception when foreign_key_violation or unique_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: B ecrit sur une source de A'; end if;

    -- 5. La lecon part avec sa source.
    perform set_config('request.jwt.claims',
        '{"sub":"d6700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    if not exists (select 1 from public.carnet_lecon where source_id = v_source) then
        raise exception '5: lecon de A disparue trop tot';
    end if;
    delete from public.carnet_source where id = v_source;
    if exists (select 1 from public.carnet_lecon) then raise exception '5: lecon orpheline'; end if;
end;
$$;

reset role;

do $$
begin
    -- 6. Aucun acces anonyme.
    if has_table_privilege('anon', 'public.carnet_lecon', 'select')
       or has_table_privilege('anon', 'public.carnet_lecon', 'insert') then
        raise exception '6: acces anonyme aux lecons';
    end if;
end;
$$;

rollback;
