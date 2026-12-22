-- Regression 0030 : origine des fiches et quota quotidien de generations IA.
-- A executer apres 0030 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A, 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d3000000-0000-4000-8000-000000000001', 't30-a@test.local', now(), '{}'),
    ('d3000000-0000-4000-8000-000000000002', 't30-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_carnet uuid;
    v_reste integer;
    v_refuse boolean;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    insert into public.carnet (eleve_id, titre)
    values (public.current_eleve_id(), 'PCT') returning id into v_carnet;

    -- 1. Origine : 'eleve' par defaut, 'ia' accepte, autre valeur refusee.
    insert into public.fiche (carnet_id, eleve_id, recto, verso)
    values (v_carnet, public.current_eleve_id(), 'Q', 'R');
    insert into public.fiche (carnet_id, eleve_id, recto, verso, origine)
    values (v_carnet, public.current_eleve_id(), 'Q2', 'R2', 'ia');
    insert into public.question_quiz (carnet_id, eleve_id, type, enonce, reponses_acceptees, origine)
    values (v_carnet, public.current_eleve_id(), 'vrai_faux', 'Vrai ?', array['vrai'], 'ia');
    if (select array_agg(origine order by recto) from public.fiche) <> array['eleve', 'ia'] then
        raise exception '1: origines des fiches inattendues';
    end if;
    v_refuse := false;
    begin
        insert into public.fiche (carnet_id, eleve_id, recto, verso, origine)
        values (v_carnet, public.current_eleve_id(), 'Q3', 'R3', 'robot');
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '1: origine inconnue acceptee'; end if;
    v_refuse := false;
    begin
        update public.fiche set origine = 'ia' where recto = 'Q';
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '1: origine modifiable apres coup'; end if;

    -- 2. Quota : 2 generations avec une limite de 2, la 3e est refusee.
    v_reste := public.reserver_generation_ia(2);
    if v_reste <> 1 then raise exception '2: 1 generation restante attendue (%)', v_reste; end if;
    v_reste := public.reserver_generation_ia(2);
    if v_reste <> 0 then raise exception '2: 0 generation restante attendue (%)', v_reste; end if;
    v_refuse := false;
    begin
        perform public.reserver_generation_ia(2);
    exception when sqlstate 'PT429' then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: limite quotidienne depassee'; end if;

    -- 3. Une generation annulee est rendue.
    perform public.annuler_generation_ia();
    if public.reserver_generation_ia(2) <> 0 then
        raise exception '3: la generation annulee n''a pas ete rendue';
    end if;
    if (select nb_generations from public.usage_ia) <> 2 then
        raise exception '3: compteur faux';
    end if;

    -- 4. Le compteur ne s'ecrit pas directement.
    v_refuse := false;
    begin
        update public.usage_ia set nb_generations = 0;
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: compteur remis a zero sans fonction'; end if;
    v_refuse := false;
    begin
        delete from public.usage_ia;
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: compteur supprimable'; end if;

    -- 5. B a son propre quota et ne voit pas celui de A.
    perform set_config('request.jwt.claims',
        '{"sub":"d3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.usage_ia) then
        raise exception '5: B voit le quota de A';
    end if;
    if public.reserver_generation_ia(2) <> 1 then
        raise exception '5: B doit avoir son propre quota';
    end if;
    perform public.annuler_generation_ia();
    perform public.annuler_generation_ia();
    if (select nb_generations from public.usage_ia) <> 0 then
        raise exception '5: le compteur ne descend pas sous zero';
    end if;
end;
$$;

reset role;

do $$
begin
    -- 6. Aucun acces anonyme.
    if has_function_privilege('anon', 'public.reserver_generation_ia(integer)', 'execute')
       or has_function_privilege('anon', 'public.annuler_generation_ia()', 'execute')
       or has_table_privilege('anon', 'public.usage_ia', 'select') then
        raise exception '6: acces anonyme au quota IA';
    end if;
end;
$$;

rollback;
