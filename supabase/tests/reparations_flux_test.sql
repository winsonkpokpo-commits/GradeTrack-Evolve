-- Regression 0024 : flux repares (onboarding admin, liste de classe, affectation
-- professeur sans conversion, lecture parent, re-invitation parent, revocation
-- ciblee, fin de liaison par l'eleve, coefficients > 9.99, code PT409).
-- A executer apres 0024, de preference hors production.
-- Toutes les donnees sont fictives et annulees par le rollback final.
-- Succes : le script se termine sans erreur.
begin;

-- ---------------------------------------------------------------------------
-- A. Intention d'onboarding : inscription e-mail (INSERT) et Google (UPDATE)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d2400000-0000-4000-8000-000000000004', 't24-onboard@test.local', now(),
     '{"nom":"Onb","prenom":"Ard","type_compte":"admin_etablissement"}'),
    ('d2400000-0000-4000-8000-000000000005', 't24-google@test.local', now(), '{}');
update auth.users
   set raw_user_meta_data = '{"type_compte":"admin_etablissement"}'
 where id = 'd2400000-0000-4000-8000-000000000005';

do $$
begin
    if (select count(*) from public.admin_etablissement_onboarding
        where utilisateur_id in ('d2400000-0000-4000-8000-000000000004',
                                 'd2400000-0000-4000-8000-000000000005')) <> 2 then
        raise exception 'A : l''intention d''onboarding admin n''est pas enregistree.';
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Donnees fictives
-- ---------------------------------------------------------------------------
--  01 eleve S, 02 admin A, 03 parent P (actif), 06 professeur T,
--  07 eleve X (sans role scolaire), 08 parent P2 (revoque, Google),
--  09 eleve Y (Google, avec une note personnelle).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data) values
    ('d2400000-0000-4000-8000-000000000001', 't24-eleve@test.local', now(), '{"nom":"Eleve","prenom":"Sam"}', '{}'),
    ('d2400000-0000-4000-8000-000000000002', 't24-admin@test.local', now(), '{}', '{}'),
    ('d2400000-0000-4000-8000-000000000003', 't24-parent@test.local', now(), '{}', '{}'),
    ('d2400000-0000-4000-8000-000000000006', 't24-prof@test.local', now(), '{}', '{}'),
    ('d2400000-0000-4000-8000-000000000007', 't24-x@test.local', now(), '{}', '{}'),
    ('d2400000-0000-4000-8000-000000000008', 't24-parent2@test.local', now(), '{}', '{"provider":"google"}'),
    ('d2400000-0000-4000-8000-000000000009', 't24-y@test.local', now(), '{}', '{"provider":"google"}');
update public.utilisateur set role = 'admin_etablissement' where id = 'd2400000-0000-4000-8000-000000000002';
update public.utilisateur set role = 'parent'
 where id in ('d2400000-0000-4000-8000-000000000003', 'd2400000-0000-4000-8000-000000000008');
update public.utilisateur set role = 'professeur' where id = 'd2400000-0000-4000-8000-000000000006';

insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id)
values ('d2410000-0000-4000-8000-000000000001', 'Ecole T24', 'Ville', 'college',
        'd2400000-0000-4000-8000-000000000002');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id)
values ('d2410000-0000-4000-8000-000000000001', 'd2400000-0000-4000-8000-000000000002',
        'd2400000-0000-4000-8000-000000000002');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d2420000-0000-4000-8000-000000000001', 'd2410000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d2420000-0000-4000-8000-000000000002', 'd2410000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.matiere (id, nom, code)
values ('d2430000-0000-4000-8000-000000000001', 'Matiere T24', 'T24');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
values ('d2410000-0000-4000-8000-000000000001', 'd2420000-0000-4000-8000-000000000001',
        'd2430000-0000-4000-8000-000000000001', 12);
insert into public.trimestre (id, classe_id, nom)
values ('d2440000-0000-4000-8000-000000000001', 'd2420000-0000-4000-8000-000000000001', 'T1');
insert into public.professeur (id, utilisateur_id, etablissement_id)
values ('d2450000-0000-4000-8000-000000000006', 'd2400000-0000-4000-8000-000000000006',
        'd2410000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id)
values ('d2450000-0000-4000-8000-000000000006', 'd2420000-0000-4000-8000-000000000001',
        'd2410000-0000-4000-8000-000000000001');
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id)
select 'd2460000-0000-4000-8000-000000000001', e.id, 'd2410000-0000-4000-8000-000000000001'
  from public.eleve e where e.utilisateur_id = 'd2400000-0000-4000-8000-000000000001';
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id)
values ('d2470000-0000-4000-8000-000000000001', 'd2460000-0000-4000-8000-000000000001',
        'd2420000-0000-4000-8000-000000000001', 'd2410000-0000-4000-8000-000000000001');
insert into public.parent (utilisateur_id, eleve_id, lien, statut, consenti_le)
select 'd2400000-0000-4000-8000-000000000003', e.id, 'pere', 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd2400000-0000-4000-8000-000000000001';
insert into public.parent (utilisateur_id, eleve_id, lien, statut, revoque_le)
select 'd2400000-0000-4000-8000-000000000008', e.id, 'mere', 'revoque', now()
  from public.eleve e where e.utilisateur_id = 'd2400000-0000-4000-8000-000000000001';
insert into public.note (eleve_id, matiere_id, valeur)
select e.id, 'd2430000-0000-4000-8000-000000000001', 11
  from public.eleve e where e.utilisateur_id = 'd2400000-0000-4000-8000-000000000009';

set local role authenticated;

do $$
declare
    v_eleve_s uuid;
    v_nombre integer;
    v_refusee boolean;
    v_resultat boolean;
begin
    -- A (suite) : l'utilisateur en onboarding cree son etablissement.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000004","role":"authenticated"}', true);
    perform * from public.finaliser_creation_etablissement(
        'Ecole Onboarding', 'Ville', 'lycee', '2nde 1', '2nde', null);
    if public.current_user_role() <> 'admin_etablissement' then
        raise exception 'A : la creation d''etablissement n''a pas promu le compte.';
    end if;

    -- H : note officielle de coefficient 12.5 (ecriture directe reservee a postgres depuis 0043).
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000006","role":"authenticated"}', true);
    select e.eleve_id into v_eleve_s from public.lister_eleves_classe_scolaire(
        'd2420000-0000-4000-8000-000000000001') e;
    if v_eleve_s is null then
        raise exception 'B : le professeur ne voit pas l''eleve de sa classe.';
    end if;
    execute 'reset role';
    insert into public.note (eleve_id, matiere_id, valeur, coefficient, inscription_id)
    values (v_eleve_s, 'd2430000-0000-4000-8000-000000000001', 14, 12.5,
            'd2470000-0000-4000-8000-000000000001');
    execute 'set local role authenticated';

    -- B : l'admin lit la liste avec nom et prenom du profil.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    select count(*) into v_nombre
      from public.lister_eleves_classe_scolaire('d2420000-0000-4000-8000-000000000001') e
     where e.nom = 'Eleve' and e.prenom = 'Sam';
    if v_nombre <> 1 then
        raise exception 'B : liste de classe incorrecte (%).', v_nombre;
    end if;
    select count(*) into v_nombre from public.lister_liaisons_scolaires() l
     where l.can_revoke and not l.can_quit and l.eleve_nom = 'Eleve';
    if v_nombre <> 1 then
        raise exception 'B : liste des liaisons incorrecte pour l''admin (%).', v_nombre;
    end if;

    -- C1 : un compte eleve ne peut pas etre converti en professeur.
    v_refusee := false;
    begin
        perform public.assigner_professeur_classe(
            'd2420000-0000-4000-8000-000000000001', 't24-x@test.local', null);
    exception when insufficient_privilege then
        v_refusee := true;
    end;
    if not v_refusee then
        raise exception 'C1 : un eleve a ete affecte comme professeur sans invitation.';
    end if;

    -- C2 : un professeur deja membre est affecte a une autre classe.
    if public.assigner_professeur_classe(
        'd2420000-0000-4000-8000-000000000002', 'T24-Prof@test.local', 'Maths')
       <> 'd2450000-0000-4000-8000-000000000006' then
        raise exception 'C2 : mauvais professeur renvoye.';
    end if;

    -- C3 : l'admin de l'etablissement peut s'affecter lui-meme.
    perform public.assigner_professeur_classe(
        'd2420000-0000-4000-8000-000000000002', 't24-admin@test.local', null);

    select count(*) into v_nombre from public.note where eleve_id = v_eleve_s;
    if v_nombre <> 1 then
        raise exception 'G : l''admin doit voir la note avant la fin de liaison (%).', v_nombre;
    end if;

    -- D : le parent consenti lit la note.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000003","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note where eleve_id = v_eleve_s;
    if v_nombre <> 1 then
        raise exception 'D : le parent consenti ne voit pas les notes (%).', v_nombre;
    end if;

    -- F1 : l'eleve re-invite le parent revoque et invite Y.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    perform public.creer_demande_lien_parent('t24-parent2@test.local', 'mere');
    perform public.creer_demande_lien_parent('t24-y@test.local', 'tuteur');

    -- Liste des liaisons : l'eleve peut quitter, pas revoquer.
    select count(*) into v_nombre from public.lister_liaisons_scolaires() l
     where l.can_quit and not l.can_revoke and l.classe_nom = '6e A';
    if v_nombre <> 1 then
        raise exception 'G : liste des liaisons incorrecte pour l''eleve (%).', v_nombre;
    end if;

    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000008","role":"authenticated"}', true);
    if public.reclamer_invitations_parent() <> 1 then
        raise exception 'F1 : le parent revoque ne peut pas reclamer la nouvelle invitation.';
    end if;
    select count(*) into v_nombre from public.note where eleve_id = v_eleve_s;
    if v_nombre <> 0 then
        raise exception 'F1 : le lien re-propose doit attendre le consentement.';
    end if;

    -- F3 : conversion refusee avec PT409 (HTTP 409) pour un eleve qui a des notes.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000009","role":"authenticated"}', true);
    v_refusee := false;
    begin
        perform public.reclamer_invitations_parent();
    exception when sqlstate 'PT409' then
        v_refusee := true;
    end;
    if not v_refusee then
        raise exception 'F3 : PT409 attendu.';
    end if;

    -- F2 : l'eleve voit ses parents et en revoque un seul.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    select count(*) into v_nombre from public.lister_parents_eleve();
    if v_nombre <> 2 then
        raise exception 'F2 : l''eleve doit voir 2 parents (%).', v_nombre;
    end if;
    perform public.activer_lien_parent(v_eleve_s, 'd2400000-0000-4000-8000-000000000008');
    v_resultat := public.revoquer_lien_parent(v_eleve_s, 'd2400000-0000-4000-8000-000000000003');
    if not v_resultat then
        raise exception 'F2 : revocation ciblee echouee.';
    end if;

    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000003","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note where eleve_id = v_eleve_s;
    if v_nombre <> 0 then
        raise exception 'F2 : le parent revoque voit encore les notes.';
    end if;
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000008","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note where eleve_id = v_eleve_s;
    if v_nombre <> 1 then
        raise exception 'F2 : l''autre parent ne doit pas etre revoque.';
    end if;

    -- G : l'eleve met fin a sa liaison.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    perform public.quitter_liaison_scolaire('d2460000-0000-4000-8000-000000000001');
    select count(*) into v_nombre from public.note where eleve_id = v_eleve_s;
    if v_nombre <> 1 then
        raise exception 'G : l''eleve doit garder ses notes.';
    end if;
    select count(*) into v_nombre from public.maquette_pedagogique
     where classe_id = 'd2420000-0000-4000-8000-000000000001';
    if v_nombre <> 0 then
        raise exception 'E : l''ancien eleve lit encore le referentiel.';
    end if;
    select count(*) into v_nombre from public.trimestre
     where classe_id = 'd2420000-0000-4000-8000-000000000001';
    if v_nombre <> 1 then
        raise exception 'E : l''ancien eleve doit garder ses periodes.';
    end if;

    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note where eleve_id = v_eleve_s;
    if v_nombre <> 0 then
        raise exception 'G : l''etablissement voit encore les notes apres la fin de liaison.';
    end if;
    select count(*) into v_nombre from public.lister_liaisons_scolaires();
    if v_nombre <> 0 then
        raise exception 'G : la liaison terminee est encore listee.';
    end if;

    -- Un compte sans liaison ne voit aucune liaison.
    perform set_config('request.jwt.claims',
        '{"sub":"d2400000-0000-4000-8000-000000000007","role":"authenticated"}', true);
    select count(*) into v_nombre from public.lister_liaisons_scolaires();
    if v_nombre <> 0 then
        raise exception 'G : un tiers voit des liaisons (%).', v_nombre;
    end if;
end;
$$;

reset role;

do $$
begin
    if (select role::text from public.utilisateur
        where id = 'd2400000-0000-4000-8000-000000000007') <> 'eleve' then
        raise exception 'C1 : le role du compte eleve a change.';
    end if;
end;
$$;

rollback;
