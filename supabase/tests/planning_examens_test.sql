-- Regression 0062 : examens prives, lien de seance interne, texte ajoute a un lien.
-- A executer apres 0062 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A, 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d6200000-0000-4000-8000-000000000001', 't62-a@test.local', now(), '{}'),
    ('d6200000-0000-4000-8000-000000000002', 't62-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_a uuid;
    v_b uuid;
    v_matiere_b uuid;
    v_examen uuid;
    v_plan uuid;
    v_carnet uuid;
    v_lien uuid;
    v_texte uuid;
    v_nb integer;
    v_refuse boolean;
    v_mauvais text;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d6200000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    v_b := public.current_eleve_id();
    insert into public.matiere (nom, eleve_id) values ('Matiere de B', v_b) returning id into v_matiere_b;

    perform set_config('request.jwt.claims',
        '{"sub":"d6200000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_a := public.current_eleve_id();

    -- 1. A note un examen, sans pouvoir le faire pour B ni avec une matiere de B.
    insert into public.examen_eleve (eleve_id, titre, date_examen)
    values (v_a, 'Examen blanc', current_date + 20) returning id into v_examen;
    v_refuse := false;
    begin
        insert into public.examen_eleve (eleve_id, titre, date_examen) values (v_b, 'X', current_date + 2);
    exception when others then v_refuse := true;
    end;
    if not v_refuse then raise exception '1: examen cree pour un autre'; end if;
    v_refuse := false;
    begin
        insert into public.examen_eleve (eleve_id, titre, date_examen, matiere_id)
        values (v_a, 'X', current_date + 2, v_matiere_b);
    exception when others then v_refuse := sqlstate = 'PT422';
    end;
    if not v_refuse then raise exception '1: matiere d''un autre acceptee'; end if;

    -- 2. Un vieil examen part a l'ajout suivant ; la limite est de 40.
    insert into public.examen_eleve (eleve_id, titre, date_examen) values (v_a, 'Ancien', current_date - 40);
    insert into public.examen_eleve (eleve_id, titre, date_examen)
    select v_a, 'E' || n, current_date + n from generate_series(1, 39) n;
    if exists (select 1 from public.examen_eleve where titre = 'Ancien') then
        raise exception '2: ancien examen garde';
    end if;
    v_refuse := false;
    begin
        insert into public.examen_eleve (eleve_id, titre, date_examen) values (v_a, 'Trop', current_date + 1);
    exception when others then v_refuse := sqlstate = 'PT413';
    end;
    if not v_refuse then raise exception '2: limite ignoree'; end if;

    -- 3. Une seance mene a une page de l'espace eleve, jamais ailleurs.
    insert into public.disponibilite_eleve (eleve_id, type_recurrence, date_disponible, heure_debut, heure_fin)
    values (v_a, 'ponctuelle', current_date, '17:00', '20:00');
    insert into public.plan_etude (eleve_id, titre, type_periode, date_debut)
    values (v_a, 'Semaine', 'hebdomadaire', current_date) returning id into v_plan;
    insert into public.seance_etude (plan_etude_id, titre, date_session, heure_debut, heure_fin, lien) values
        (v_plan, 'SVT : révision', current_date, '18:00', '18:45', '/dashboard/ressources?q=Fran%C3%A7ais'),
        (v_plan, 'Sans lien', current_date, '19:00', '19:45', null);
    foreach v_mauvais in array array['https://exemple.test', '//exemple.test', '/dashboard/a b', 'javascript:x'] loop
        v_refuse := false;
        begin
            update public.seance_etude set lien = v_mauvais where plan_etude_id = v_plan;
        exception when check_violation then v_refuse := true;
        end;
        if not v_refuse then raise exception '3: lien accepte : %', v_mauvais; end if;
    end loop;

    -- 4. Le texte s'ajoute apres la note, une seule fois.
    insert into public.carnet (eleve_id, titre) values (v_a, 'SVT') returning id into v_carnet;
    v_lien := public.ajouter_source_carnet(v_carnet, 'lien', 'Cellule', 'https://fr.vikidia.org/wiki/Cellule', array['Ma note']);
    v_texte := public.ajouter_source_carnet(v_carnet, 'texte', 'Cours', null, array['Texte']);
    perform public.completer_lien_carnet(v_lien, array['Une cellule.', ' ', 'Son noyau.']);
    perform public.completer_lien_carnet(v_lien, array['Une cellule.', 'Son noyau.']);
    select count(*) into v_nb from public.carnet_passage where source_id = v_lien;
    if v_nb <> 3 or (select texte from public.carnet_passage where source_id = v_lien and ordre = 1) <> 'Ma note' then
        raise exception '4: passages attendus 3, obtenus %', v_nb;
    end if;
    if (select nb_caracteres from public.carnet_source where id = v_lien) <> 7 + 12 + 10 then
        raise exception '4: taille fausse';
    end if;
    v_refuse := false;
    begin
        perform public.completer_lien_carnet(v_texte, array['X']);
    exception when others then v_refuse := sqlstate = 'PT404';
    end;
    if not v_refuse then raise exception '4: un cours a ete complete comme un lien'; end if;
    v_refuse := false;
    begin
        perform public.completer_lien_carnet(v_lien, array(select repeat(chr(65 + n % 26), 3000) || n from generate_series(1, 101) n));
    exception when others then v_refuse := sqlstate = 'PT413';
    end;
    if not v_refuse then raise exception '4: source trop grande acceptee'; end if;

    -- 5. B ne voit, n'efface et ne complete rien de A.
    perform set_config('request.jwt.claims',
        '{"sub":"d6200000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.examen_eleve) then raise exception '5: B voit les examens de A'; end if;
    delete from public.examen_eleve where id = v_examen;
    get diagnostics v_nb = row_count;
    if v_nb <> 0 then raise exception '5: B efface un examen de A'; end if;
    v_refuse := false;
    begin
        perform public.completer_lien_carnet(v_lien, array['X']);
    exception when others then v_refuse := sqlstate = 'PT404';
    end;
    if not v_refuse then raise exception '5: B complete un lien de A'; end if;
end;
$$;

-- 6. Rien sans connexion.
reset role;
do $$
begin
    if has_table_privilege('anon', 'public.examen_eleve', 'select')
       or has_table_privilege('authenticated', 'public.examen_eleve', 'update')
       or has_function_privilege('anon', 'public.completer_lien_carnet(uuid, text[])', 'execute') then
        raise exception '6: droits trop larges';
    end if;
end;
$$;

rollback;
