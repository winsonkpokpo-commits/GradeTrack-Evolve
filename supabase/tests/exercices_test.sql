-- Regression 0060 : les exercices d'un cours restent prives et partent avec leur source.
-- A executer apres 0060 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A, 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d6000000-0000-4000-8000-000000000001', 't60-a@test.local', now(), '{}'),
    ('d6000000-0000-4000-8000-000000000002', 't60-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_carnet uuid;
    v_source uuid;
    v_exercice uuid;
    v_eleve_a uuid;
    v_nb integer;
    v_refuse boolean;
    v_mauvaise jsonb;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_eleve_a := public.current_eleve_id();
    insert into public.carnet (eleve_id, titre) values (v_eleve_a, 'PCT') returning id into v_carnet;
    v_source := public.ajouter_source_carnet(v_carnet, 'texte', 'Ohm', null, array['U = R x I']);

    -- 1. A enregistre un exercice, sans bilan, puis donne son bilan.
    insert into public.exercice (source_id, eleve_id, niveau, titre, enonce, questions)
    values (v_source, v_eleve_a, 'bases', 'Circuit', 'Un circuit...', '[{"enonce":"Calculez I."}]')
    returning id into v_exercice;
    if (select bilan from public.exercice where id = v_exercice) is not null then
        raise exception '1: bilan donne d''avance';
    end if;
    update public.exercice set bilan = 'reussi' where id = v_exercice;
    if (select bilan from public.exercice where id = v_exercice) is distinct from 'reussi' then
        raise exception '1: bilan perdu';
    end if;

    -- 2. Valeurs refusees.
    v_refuse := false;
    begin
        update public.exercice set bilan = 'parfait' where id = v_exercice;
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: bilan inconnu accepte'; end if;
    foreach v_mauvaise in array array[
        '{"a":1}'::jsonb, '[]'::jsonb,
        (select jsonb_agg(n) from generate_series(1, 9) n),
        jsonb_build_array(repeat('a', 41000))
    ] loop
        v_refuse := false;
        begin
            insert into public.exercice (source_id, eleve_id, niveau, titre, enonce, questions)
            values (v_source, v_eleve_a, 'bases', 'T', 'E', v_mauvaise);
        exception when check_violation then v_refuse := true;
        end;
        if not v_refuse then raise exception '2: questions mal formees acceptees : %', left(v_mauvaise::text, 40); end if;
    end loop;

    -- 3. Le corrige verifie ne se modifie pas.
    v_refuse := false;
    begin
        update public.exercice set questions = '[{"enonce":"Autre"}]' where id = v_exercice;
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: corrige modifiable'; end if;

    -- 4. B ne voit, ne modifie, ne supprime et n'ajoute rien chez A.
    perform set_config('request.jwt.claims',
        '{"sub":"d6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.exercice) then raise exception '4: B voit l''exercice de A'; end if;
    update public.exercice set bilan = 'a_refaire' where id = v_exercice;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '4: B modifie l''exercice de A'; end if;
    delete from public.exercice where id = v_exercice;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '4: B supprime l''exercice de A'; end if;
    v_refuse := false;
    begin
        insert into public.exercice (source_id, eleve_id, niveau, titre, enonce, questions)
        values (v_source, v_eleve_a, 'bases', 'T', 'E', '[1]');
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: B ecrit au nom de A'; end if;
    v_refuse := false;
    begin
        insert into public.exercice (source_id, eleve_id, niveau, titre, enonce, questions)
        values (v_source, public.current_eleve_id(), 'bases', 'T', 'E', '[1]');
    exception when foreign_key_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: B ecrit sur une source de A'; end if;

    -- 5. Pas plus de 30 exercices par cours.
    perform set_config('request.jwt.claims',
        '{"sub":"d6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    for v_nb in 1..29 loop
        insert into public.exercice (source_id, eleve_id, niveau, titre, enonce, questions)
        values (v_source, v_eleve_a, 'bases', 'T', 'E', '[1]');
    end loop;
    v_refuse := false;
    begin
        insert into public.exercice (source_id, eleve_id, niveau, titre, enonce, questions)
        values (v_source, v_eleve_a, 'bases', 'T', 'E', '[1]');
    exception when sqlstate 'PT413' then v_refuse := true;
    end;
    if not v_refuse then raise exception '5: limite par cours ignoree'; end if;

    -- 6. Les exercices partent avec leur source.
    if (select count(*) from public.exercice) <> 30 then raise exception '6: exercices disparus trop tot'; end if;
    delete from public.carnet_source where id = v_source;
    if exists (select 1 from public.exercice) then raise exception '6: exercice orphelin'; end if;
end;
$$;

reset role;

do $$
begin
    -- 7. Aucun acces anonyme.
    if has_table_privilege('anon', 'public.exercice', 'select')
       or has_table_privilege('anon', 'public.exercice', 'insert') then
        raise exception '7: acces anonyme aux exercices';
    end if;
end;
$$;

rollback;
