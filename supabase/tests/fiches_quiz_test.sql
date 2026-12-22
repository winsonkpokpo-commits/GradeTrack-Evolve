-- Regression 0029 : fiches en revision espacee et quiz du carnet.
-- A executer apres 0029 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A (proprietaire), 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d2900000-0000-4000-8000-000000000001', 't29-a@test.local', now(), '{}'),
    ('d2900000-0000-4000-8000-000000000002', 't29-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_carnet uuid;
    v_source uuid;
    v_passage uuid;
    v_fiche uuid;
    v_fiche2 uuid;
    v_boite smallint;
    v_date date;
    v_refuse boolean;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d2900000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    insert into public.carnet (eleve_id, titre)
    values (public.current_eleve_id(), 'SVT — la cellule') returning id into v_carnet;
    v_source := public.ajouter_source_carnet(v_carnet, 'texte', 'Cours', null,
        array['La mitochondrie produit l''energie de la cellule.']);
    select id into v_passage from public.carnet_passage where source_id = v_source;

    -- 1. Une fiche nouvelle est a reviser aujourd'hui, en boite 1.
    insert into public.fiche (carnet_id, eleve_id, recto, verso, passage_id)
    values (v_carnet, public.current_eleve_id(), 'Role de la mitochondrie ?',
            'Produire l''energie de la cellule.', v_passage)
    returning id into v_fiche;
    insert into public.fiche (carnet_id, eleve_id, recto, verso)
    values (v_carnet, public.current_eleve_id(), 'Noyau ?', 'Contient l''ADN.')
    returning id into v_fiche2;
    if public.nombre_fiches_a_reviser() <> 2 then
        raise exception '1: 2 fiches a reviser attendues';
    end if;
    if (select boite from public.fiche where id = v_fiche) <> 1 then
        raise exception '1: une fiche nouvelle commence en boite 1';
    end if;

    -- 2. « su » : boite 2, revue demain ; puis 2, 4, 8 jours, et 16 en boite 5.
    select r.boite, r.prochaine_revision into v_boite, v_date from public.reviser_fiche(v_fiche, 'su') r;
    if v_boite <> 2 or v_date <> public.date_benin() + 1 then
        raise exception '2: apres un succes : boite 2, demain (% , %)', v_boite, v_date;
    end if;
    if public.nombre_fiches_a_reviser() <> 1 then
        raise exception '2: la fiche sue sort de la file du jour';
    end if;
    select r.boite, r.prochaine_revision into v_boite, v_date from public.reviser_fiche(v_fiche, 'su') r;
    if v_boite <> 3 or v_date <> public.date_benin() + 2 then raise exception '2: boite 3 -> 2 jours'; end if;
    select r.boite, r.prochaine_revision into v_boite, v_date from public.reviser_fiche(v_fiche, 'su') r;
    if v_boite <> 4 or v_date <> public.date_benin() + 4 then raise exception '2: boite 4 -> 4 jours'; end if;
    select r.boite, r.prochaine_revision into v_boite, v_date from public.reviser_fiche(v_fiche, 'su') r;
    if v_boite <> 5 or v_date <> public.date_benin() + 8 then raise exception '2: boite 5 -> 8 jours'; end if;
    select r.boite, r.prochaine_revision into v_boite, v_date from public.reviser_fiche(v_fiche, 'su') r;
    if v_boite <> 5 or v_date <> public.date_benin() + 16 then raise exception '2: reste en 5 -> 16 jours'; end if;

    -- 3. « rate » : retour en boite 1, a revoir aujourd'hui ; compteurs a jour.
    select r.boite, r.prochaine_revision into v_boite, v_date from public.reviser_fiche(v_fiche, 'rate') r;
    if v_boite <> 1 or v_date <> public.date_benin() then
        raise exception '3: apres un echec : boite 1, aujourd''hui';
    end if;
    if (select (nb_revisions, nb_reussites) from public.fiche where id = v_fiche) <> (6, 5) then
        raise exception '3: compteurs de revision faux';
    end if;
    if (select count(*) from public.revision_fiche where fiche_id = v_fiche) <> 6 then
        raise exception '3: historique incomplet';
    end if;

    -- 4. La progression ne se modifie pas directement.
    v_refuse := false;
    begin
        update public.fiche set boite = 5, prochaine_revision = date '2099-01-01' where id = v_fiche;
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: boite modifiable sans reviser_fiche'; end if;
    v_refuse := false;
    begin
        insert into public.revision_fiche (fiche_id, eleve_id, resultat, boite_avant)
        values (v_fiche, public.current_eleve_id(), 'su', 1);
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: historique falsifiable'; end if;
    v_refuse := false;
    begin
        perform public.reviser_fiche(v_fiche, 'peut-etre');
    exception when sqlstate 'PT422' then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: resultat invalide accepte'; end if;

    -- 5. Questions : formes valides, formes invalides refusees.
    insert into public.question_quiz (carnet_id, eleve_id, type, enonce, choix, reponses_acceptees, explication)
    values
        (v_carnet, public.current_eleve_id(), 'qcm', 'Organite de l''energie ?',
         array['Noyau', 'Mitochondrie', 'Ribosome'], array['Mitochondrie'], 'Voir le cours.'),
        (v_carnet, public.current_eleve_id(), 'vrai_faux', 'Le noyau contient l''ADN.',
         '{}', array['vrai'], null),
        (v_carnet, public.current_eleve_id(), 'reponse_courte', 'Unite de base du vivant ?',
         '{}', array['cellule', 'la cellule'], null);
    v_refuse := false;
    begin
        insert into public.question_quiz (carnet_id, eleve_id, type, enonce, choix, reponses_acceptees)
        values (v_carnet, public.current_eleve_id(), 'qcm', 'Bonne reponse absente',
                array['A', 'B'], array['C']);
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '5: QCM dont la reponse n''est pas un choix accepte'; end if;
    v_refuse := false;
    begin
        insert into public.question_quiz (carnet_id, eleve_id, type, enonce, choix, reponses_acceptees)
        values (v_carnet, public.current_eleve_id(), 'vrai_faux', 'Peut-etre', '{}', array['peut-etre']);
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '5: vrai/faux invalide accepte'; end if;

    insert into public.tentative_quiz (carnet_id, eleve_id, nb_questions, nb_correctes)
    values (v_carnet, public.current_eleve_id(), 3, 2);

    -- 6. Supprimer le passage cite garde la fiche, sans lien.
    perform set_config('t29.carnet', v_carnet::text, true);
    perform set_config('t29.fiche', v_fiche::text, true);
    perform set_config('t29.eleve_a', public.current_eleve_id()::text, true);
    delete from public.carnet_source where id = v_source;
    if (select passage_id from public.fiche where id = v_fiche) is not null
       or not exists (select 1 from public.fiche where id = v_fiche) then
        raise exception '6: la fiche doit rester, sans passage';
    end if;
end;
$$;

do $$
declare
    v_carnet uuid := current_setting('t29.carnet')::uuid;
    v_fiche uuid := current_setting('t29.fiche')::uuid;
    v_lignes integer;
    v_refuse boolean;
begin
    -- 7. B ne voit ni ne revise rien de A, et ne peut rien creer chez A.
    perform set_config('request.jwt.claims',
        '{"sub":"d2900000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.fiche) or exists (select 1 from public.revision_fiche)
       or exists (select 1 from public.question_quiz) or exists (select 1 from public.tentative_quiz)
       or exists (select 1 from public.fiches_a_reviser())
       or public.nombre_fiches_a_reviser() <> 0 then
        raise exception '7: B voit des donnees de A';
    end if;
    v_refuse := false;
    begin
        perform public.reviser_fiche(v_fiche, 'su');
    exception when sqlstate 'PT404' then v_refuse := true;
    end;
    if not v_refuse then raise exception '7: B a revise une fiche de A'; end if;
    delete from public.fiche where id = v_fiche;
    get diagnostics v_lignes = row_count;
    if v_lignes <> 0 then raise exception '7: B a supprime une fiche de A'; end if;
    v_refuse := false;
    begin
        insert into public.fiche (carnet_id, eleve_id, recto, verso)
        values (v_carnet, current_setting('t29.eleve_a')::uuid, 'Intrus', 'Intrus');
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '7: B a cree une fiche chez A'; end if;
    -- B rattache une fiche a son nom au carnet de A : la cle composite refuse.
    v_refuse := false;
    begin
        insert into public.fiche (carnet_id, eleve_id, recto, verso)
        values (v_carnet, public.current_eleve_id(), 'Intrus', 'Intrus');
    exception when foreign_key_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '7: fiche de B rattachee au carnet de A'; end if;

    -- 8. Supprimer le carnet supprime fiches, revisions, questions, tentatives.
    perform set_config('request.jwt.claims',
        '{"sub":"d2900000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    delete from public.carnet where id = v_carnet;
    if exists (select 1 from public.fiche) or exists (select 1 from public.revision_fiche)
       or exists (select 1 from public.question_quiz) or exists (select 1 from public.tentative_quiz) then
        raise exception '8: donnees restantes apres suppression du carnet';
    end if;
end;
$$;

reset role;

do $$
begin
    -- 9. Aucun acces anonyme.
    if has_table_privilege('anon', 'public.fiche', 'select')
       or has_table_privilege('anon', 'public.question_quiz', 'select')
       or has_function_privilege('anon', 'public.reviser_fiche(uuid, text)', 'execute')
       or has_function_privilege('anon', 'public.fiches_a_reviser(uuid, integer)', 'execute') then
        raise exception '9: acces anonyme aux fiches ou quiz';
    end if;
end;
$$;

rollback;
