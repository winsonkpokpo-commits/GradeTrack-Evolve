-- Regression 0034 : suppression de son propre compte (eleve ou parent).
-- A executer apres 0034 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final :
-- aucun compte reel n'est touche. Succes : le script se termine sans erreur.
begin;

--  01 eleve S (supprime son compte), 02 admin A, 03 parent P de S,
--  04 parent Q de O (supprime son compte), 05 professeur T, 06 eleve O.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d3400000-0000-4000-8000-000000000001', 't34-s@test.local', now(), '{}'),
    ('d3400000-0000-4000-8000-000000000002', 't34-a@test.local', now(), '{}'),
    ('d3400000-0000-4000-8000-000000000003', 't34-p@test.local', now(), '{}'),
    ('d3400000-0000-4000-8000-000000000004', 't34-q@test.local', now(), '{}'),
    ('d3400000-0000-4000-8000-000000000005', 't34-t@test.local', now(), '{}'),
    ('d3400000-0000-4000-8000-000000000006', 't34-o@test.local', now(), '{}');
update public.utilisateur set role = 'admin_etablissement' where id = 'd3400000-0000-4000-8000-000000000002';
update public.utilisateur set role = 'parent'
 where id in ('d3400000-0000-4000-8000-000000000003', 'd3400000-0000-4000-8000-000000000004');
update public.utilisateur set role = 'professeur' where id = 'd3400000-0000-4000-8000-000000000005';

select set_config('t34.eleve_s', (select id::text from public.eleve
                                  where utilisateur_id = 'd3400000-0000-4000-8000-000000000001'), true);
select set_config('t34.eleve_o', (select id::text from public.eleve
                                  where utilisateur_id = 'd3400000-0000-4000-8000-000000000006'), true);

-- Etablissement, classe, periode et professeur.
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id)
values ('d3410000-0000-4000-8000-000000000001', 'Ecole T34', 'Ville', 'college',
        'd3400000-0000-4000-8000-000000000002');
insert into public.classe (id, etablissement_id, nom, niveau)
values ('d3420000-0000-4000-8000-000000000001', 'd3410000-0000-4000-8000-000000000001', '5e A', '5e');
insert into public.trimestre (id, classe_id, nom)
values ('d3440000-0000-4000-8000-000000000001', 'd3420000-0000-4000-8000-000000000001', 'T1');
insert into public.matiere (id, nom, code)
values ('d3430000-0000-4000-8000-000000000001', 'Matiere T34', 'T34');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
values ('d3410000-0000-4000-8000-000000000001', 'd3420000-0000-4000-8000-000000000001',
        'd3430000-0000-4000-8000-000000000001', 2);
insert into public.professeur (id, utilisateur_id, etablissement_id)
values ('d3450000-0000-4000-8000-000000000005', 'd3400000-0000-4000-8000-000000000005',
        'd3410000-0000-4000-8000-000000000001');

-- Donnees de S : liaison, inscription, note du professeur, note personnelle,
-- matiere personnelle, plan, recommandation, emploi du temps, lien
-- parent, carnet complet, objectif, notification, invitations.
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id)
values ('d3460000-0000-4000-8000-000000000001', current_setting('t34.eleve_s')::uuid,
        'd3410000-0000-4000-8000-000000000001');
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id)
values ('d3470000-0000-4000-8000-000000000001', 'd3460000-0000-4000-8000-000000000001',
        'd3420000-0000-4000-8000-000000000001', 'd3410000-0000-4000-8000-000000000001');
insert into public.note (eleve_id, matiere_id, valeur, trimestre_id, inscription_id, saisie_par_utilisateur_id)
values (current_setting('t34.eleve_s')::uuid, 'd3430000-0000-4000-8000-000000000001', 13,
        'd3440000-0000-4000-8000-000000000001', 'd3470000-0000-4000-8000-000000000001',
        'd3400000-0000-4000-8000-000000000005');
insert into public.matiere (id, nom, eleve_id)
values ('d3430000-0000-4000-8000-0000000000aa', 'Perso S', current_setting('t34.eleve_s')::uuid);
insert into public.note (eleve_id, matiere_id, valeur)
values (current_setting('t34.eleve_s')::uuid, 'd3430000-0000-4000-8000-0000000000aa', 9);
insert into public.plan_etude (id, eleve_id, titre, type_periode, date_debut)
values ('d3480000-0000-4000-8000-000000000001', current_setting('t34.eleve_s')::uuid, 'Plan', 'hebdomadaire', current_date);
insert into public.recommandation_ia (eleve_id, type, contenu, plan_etude_id)
values (current_setting('t34.eleve_s')::uuid, 'conseil', 'Reviser', 'd3480000-0000-4000-8000-000000000001');
insert into public.emploi_du_temps (eleve_id, jour_semaine, heure_debut, heure_fin)
values (current_setting('t34.eleve_s')::uuid, 1, '08:00', '09:00');
insert into public.parent (utilisateur_id, eleve_id, lien, statut, consenti_le)
values ('d3400000-0000-4000-8000-000000000003', current_setting('t34.eleve_s')::uuid, 'pere', 'actif', now());
insert into public.carnet (id, eleve_id, titre, matiere_id)
values ('d3490000-0000-4000-8000-000000000001', current_setting('t34.eleve_s')::uuid, 'Carnet S',
        'd3430000-0000-4000-8000-0000000000aa');
insert into public.carnet_source (id, carnet_id, eleve_id, type, titre)
values ('d34a0000-0000-4000-8000-000000000001', 'd3490000-0000-4000-8000-000000000001',
        current_setting('t34.eleve_s')::uuid, 'texte', 'Cours');
insert into public.carnet_passage (id, source_id, eleve_id, ordre, texte)
values ('d34b0000-0000-4000-8000-000000000001', 'd34a0000-0000-4000-8000-000000000001',
        current_setting('t34.eleve_s')::uuid, 1, 'La loi d''Ohm.');
insert into public.fiche (carnet_id, eleve_id, recto, verso, passage_id)
values ('d3490000-0000-4000-8000-000000000001', current_setting('t34.eleve_s')::uuid, 'Ohm ?', 'U = RI',
        'd34b0000-0000-4000-8000-000000000001');
insert into public.question_quiz (carnet_id, eleve_id, type, enonce, reponses_acceptees)
values ('d3490000-0000-4000-8000-000000000001', current_setting('t34.eleve_s')::uuid, 'reponse_courte',
        'Unite ?', array['ohm']);
insert into public.tentative_quiz (carnet_id, eleve_id, nb_questions, nb_correctes)
values ('d3490000-0000-4000-8000-000000000001', current_setting('t34.eleve_s')::uuid, 1, 1);
insert into public.objectif_matiere (eleve_id, matiere_id, moyenne_visee)
values (current_setting('t34.eleve_s')::uuid, 'd3430000-0000-4000-8000-000000000001', 12);
insert into public.notification (utilisateur_id, message)
values ('d3400000-0000-4000-8000-000000000001', 'Bonjour');
insert into public.invitation_eleve_etablissement
    (etablissement_id, classe_id, email_invite, expire_le, cree_par_utilisateur_id,
     statut, acceptee_par_utilisateur_id, acceptee_le)
values ('d3410000-0000-4000-8000-000000000001', 'd3420000-0000-4000-8000-000000000001',
        't34-s@test.local', now() + interval '7 days', 'd3400000-0000-4000-8000-000000000002',
        'acceptee', 'd3400000-0000-4000-8000-000000000001', now());
insert into public.invitation_parent (eleve_id, email_parent, lien)
values (current_setting('t34.eleve_s')::uuid, 'quelquun@test.local', 'mere');

-- Donnees de O, qui doivent rester intactes, et lien de Q vers O.
insert into public.note (eleve_id, matiere_id, valeur)
values (current_setting('t34.eleve_o')::uuid, 'd3430000-0000-4000-8000-000000000001', 15);
insert into public.carnet (eleve_id, titre)
values (current_setting('t34.eleve_o')::uuid, 'Carnet O');
insert into public.parent (utilisateur_id, eleve_id, lien, statut, consenti_le)
values ('d3400000-0000-4000-8000-000000000004', current_setting('t34.eleve_o')::uuid, 'mere', 'actif', now());
insert into public.invitation_parent (eleve_id, email_parent, lien)
values (current_setting('t34.eleve_o')::uuid, 't34-q@test.local', 'tuteur');

set local role authenticated;

do $$
declare
    v_refuse boolean;
begin
    -- 1. Mauvaise confirmation refusee.
    perform set_config('request.jwt.claims',
        '{"sub":"d3400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_refuse := false;
    begin
        perform public.supprimer_mon_compte('supprimer');
    exception when sqlstate 'PT422' then v_refuse := true;
    end;
    if not v_refuse then raise exception '1: confirmation inexacte acceptee'; end if;

    -- 2. Professeur et admin d'etablissement refuses.
    perform set_config('request.jwt.claims',
        '{"sub":"d3400000-0000-4000-8000-000000000005","role":"authenticated"}', true);
    v_refuse := false;
    begin
        perform public.supprimer_mon_compte('SUPPRIMER');
    exception when sqlstate 'PT403' then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: compte professeur supprime'; end if;
    perform set_config('request.jwt.claims',
        '{"sub":"d3400000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    v_refuse := false;
    begin
        perform public.supprimer_mon_compte('SUPPRIMER');
    exception when sqlstate 'PT403' then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: compte admin supprime'; end if;

    -- 3. S supprime son compte.
    perform set_config('request.jwt.claims',
        '{"sub":"d3400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    perform public.supprimer_mon_compte('SUPPRIMER');

    -- 4. Q (parent) supprime son compte.
    perform set_config('request.jwt.claims',
        '{"sub":"d3400000-0000-4000-8000-000000000004","role":"authenticated"}', true);
    perform public.supprimer_mon_compte('SUPPRIMER');
end;
$$;

reset role;

do $$
declare
    v_s uuid := current_setting('t34.eleve_s')::uuid;
    v_o uuid := current_setting('t34.eleve_o')::uuid;
    v_s_uid uuid := 'd3400000-0000-4000-8000-000000000001';
    v_q_uid uuid := 'd3400000-0000-4000-8000-000000000004';
begin
    -- 5. Plus rien de S.
    if exists (select 1 from auth.users where id = v_s_uid) then raise exception '5: login de S'; end if;
    if exists (select 1 from public.utilisateur where id = v_s_uid) then raise exception '5: profil de S'; end if;
    if exists (select 1 from public.eleve where id = v_s) then raise exception '5: eleve S'; end if;
    if exists (select 1 from public.note where eleve_id = v_s) then raise exception '5: notes de S'; end if;
    if exists (select 1 from public.matiere where eleve_id = v_s) then raise exception '5: matiere de S'; end if;
    if exists (select 1 from public.plan_etude where eleve_id = v_s) then raise exception '5: plan de S'; end if;
    if exists (select 1 from public.recommandation_ia where eleve_id = v_s) then raise exception '5: recommandation'; end if;
    if exists (select 1 from public.emploi_du_temps where eleve_id = v_s) then raise exception '5: emploi du temps'; end if;
    if exists (select 1 from public.liaison_eleve_etablissement where eleve_id = v_s) then raise exception '5: liaison'; end if;
    if exists (select 1 from public.inscription_eleve_classe where id = 'd3470000-0000-4000-8000-000000000001') then
        raise exception '5: inscription';
    end if;
    if exists (select 1 from public.parent where eleve_id = v_s) then raise exception '5: lien parent de S'; end if;
    if exists (select 1 from public.carnet where eleve_id = v_s) then raise exception '5: carnet'; end if;
    if exists (select 1 from public.carnet_passage where eleve_id = v_s) then raise exception '5: passage'; end if;
    if exists (select 1 from public.fiche where eleve_id = v_s) then raise exception '5: fiche'; end if;
    if exists (select 1 from public.question_quiz where eleve_id = v_s) then raise exception '5: question'; end if;
    if exists (select 1 from public.tentative_quiz where eleve_id = v_s) then raise exception '5: tentative'; end if;
    if exists (select 1 from public.objectif_matiere where eleve_id = v_s) then raise exception '5: objectif'; end if;
    if exists (select 1 from public.notification where utilisateur_id = v_s_uid) then raise exception '5: notification'; end if;
    if exists (select 1 from public.invitation_eleve_etablissement where email_invite = 't34-s@test.local') then
        raise exception '5: invitation scolaire de S';
    end if;
    if exists (select 1 from public.invitation_parent where eleve_id = v_s) then raise exception '5: invitation parent de S'; end if;

    -- 6. Plus rien de Q.
    if exists (select 1 from auth.users where id = v_q_uid) then raise exception '6: login de Q'; end if;
    if exists (select 1 from public.utilisateur where id = v_q_uid) then raise exception '6: profil de Q'; end if;
    if exists (select 1 from public.parent where utilisateur_id = v_q_uid) then raise exception '6: lien de Q'; end if;
    if exists (select 1 from public.invitation_parent where email_parent = 't34-q@test.local') then
        raise exception '6: invitation adressee a Q';
    end if;

    -- 7. Les autres comptes et l'etablissement restent intacts.
    if (select count(*) from public.note where eleve_id = v_o) <> 1 then raise exception '7: note de O'; end if;
    if (select count(*) from public.carnet where eleve_id = v_o) <> 1 then raise exception '7: carnet de O'; end if;
    if not exists (select 1 from public.utilisateur where id = 'd3400000-0000-4000-8000-000000000003') then
        raise exception '7: parent P supprime';
    end if;
    if not exists (select 1 from public.professeur where id = 'd3450000-0000-4000-8000-000000000005') then
        raise exception '7: professeur supprime';
    end if;
    if not exists (select 1 from public.classe where id = 'd3420000-0000-4000-8000-000000000001')
       or not exists (select 1 from public.trimestre where id = 'd3440000-0000-4000-8000-000000000001')
       or not exists (select 1 from public.matiere where id = 'd3430000-0000-4000-8000-000000000001') then
        raise exception '7: donnees de l''etablissement supprimees';
    end if;

    -- 8. Pas d'appel anonyme.
    if has_function_privilege('anon', 'public.supprimer_mon_compte(text)', 'execute') then
        raise exception '8: appel anonyme autorise';
    end if;
end;
$$;

rollback;
