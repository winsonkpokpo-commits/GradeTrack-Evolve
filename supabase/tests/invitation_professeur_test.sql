-- Regression 0025 : un compte ne devient professeur qu'en acceptant une
-- invitation. A executer apres 0025, de preference hors production.
-- Toutes les donnees sont fictives et annulees par le rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 admin A (Ecole E), 02 professeur T (E), 03 eleve vierge B,
--  04 eleve N (avec une note), 05 parent P, 06 eleve O (tiers),
--  07 admin AX d'une autre ecole, 08 eleve U (adresse non verifiee).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d2500000-0000-4000-8000-000000000001', 't25-admin@test.local', now(), '{}'),
    ('d2500000-0000-4000-8000-000000000002', 't25-prof@test.local', now(), '{}'),
    ('d2500000-0000-4000-8000-000000000003', 't25-vierge@test.local', now(), '{}'),
    ('d2500000-0000-4000-8000-000000000004', 't25-notes@test.local', now(), '{}'),
    ('d2500000-0000-4000-8000-000000000005', 't25-parent@test.local', now(), '{}'),
    ('d2500000-0000-4000-8000-000000000006', 't25-tiers@test.local', now(), '{}'),
    ('d2500000-0000-4000-8000-000000000007', 't25-autre-admin@test.local', now(), '{}'),
    ('d2500000-0000-4000-8000-000000000008', 't25-nonverifie@test.local', null, '{}');
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d2500000-0000-4000-8000-000000000001', 'd2500000-0000-4000-8000-000000000007');
update public.utilisateur set role = 'professeur' where id = 'd2500000-0000-4000-8000-000000000002';
update public.utilisateur set role = 'parent' where id = 'd2500000-0000-4000-8000-000000000005';

insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d2510000-0000-4000-8000-000000000001', 'Ecole T25', 'Ville', 'college', 'd2500000-0000-4000-8000-000000000001'),
    ('d2510000-0000-4000-8000-000000000002', 'Autre T25', 'Ville', 'college', 'd2500000-0000-4000-8000-000000000007');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id) values
    ('d2510000-0000-4000-8000-000000000001', 'd2500000-0000-4000-8000-000000000001', 'd2500000-0000-4000-8000-000000000001'),
    ('d2510000-0000-4000-8000-000000000002', 'd2500000-0000-4000-8000-000000000007', 'd2500000-0000-4000-8000-000000000007');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d2520000-0000-4000-8000-000000000001', 'd2510000-0000-4000-8000-000000000001', '5e A', '5e'),
    ('d2520000-0000-4000-8000-000000000002', 'd2510000-0000-4000-8000-000000000001', '5e B', '5e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d2530000-0000-4000-8000-000000000002', 'd2500000-0000-4000-8000-000000000002', 'd2510000-0000-4000-8000-000000000001');
insert into public.matiere (id, nom, code) values ('d2540000-0000-4000-8000-000000000001', 'Matiere T25', 'T25');
insert into public.note (eleve_id, matiere_id, valeur)
select e.id, 'd2540000-0000-4000-8000-000000000001', 12
  from public.eleve e where e.utilisateur_id = 'd2500000-0000-4000-8000-000000000004';

set local role authenticated;

do $$
declare
    v_resultat text;
    v_professeur_id uuid;
    v_invitation_b uuid;
    v_invitation_bis uuid;
    v_invitation_inconnu uuid;
    v_invitation_n uuid;
    v_invitation_n2 uuid;
    v_invitation_p uuid;
    v_invitation_ax uuid;
    v_invitation_u uuid;
    v_nombre integer;
    v_refusee boolean;
begin
    -- 1. Un professeur ne peut pas ajouter de collegue.
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    v_refusee := false;
    begin
        perform * from public.ajouter_professeur_classe(
            'd2520000-0000-4000-8000-000000000001', 't25-vierge@test.local', null);
    exception when insufficient_privilege then v_refusee := true;
    end;
    if not v_refusee then raise exception '1 : un professeur a pu ajouter un collegue.'; end if;

    -- Acces direct a la table refuse.
    v_refusee := false;
    begin
        perform 1 from public.invitation_professeur;
    exception when insufficient_privilege then v_refusee := true;
    end;
    if not v_refusee then raise exception '1 : invitation_professeur lisible directement.'; end if;

    -- 2. L'admin affecte directement un professeur deja membre, et lui-meme.
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    select a.resultat, a.professeur_id into v_resultat, v_professeur_id
      from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 'T25-Prof@test.local', 'Maths') a;
    if v_resultat <> 'affecte' or v_professeur_id <> 'd2530000-0000-4000-8000-000000000002' then
        raise exception '2 : affectation directe attendue (% / %).', v_resultat, v_professeur_id;
    end if;
    select a.resultat into v_resultat
      from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000002', 't25-admin@test.local', null) a;
    if v_resultat <> 'affecte' then raise exception '2 : l''admin doit pouvoir s''affecter.'; end if;

    -- 3. Les autres comptes recoivent une invitation (une seule en attente).
    select a.resultat, a.invitation_id into v_resultat, v_invitation_b
      from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 't25-vierge@test.local', 'SVT') a;
    if v_resultat <> 'invite' or v_invitation_b is null then
        raise exception '3 : invitation attendue pour un eleve.';
    end if;
    select a.invitation_id into v_invitation_bis
      from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 't25-vierge@test.local', null) a;
    if v_invitation_bis <> v_invitation_b then
        raise exception '3 : une seconde invitation en attente a ete creee.';
    end if;

    -- 4. Meme reponse pour une adresse sans compte.
    select a.resultat, a.invitation_id into v_resultat, v_invitation_inconnu
      from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 'personne@test.local', null) a;
    if v_resultat <> 'invite' then raise exception '4 : la reponse revele l''absence de compte.'; end if;

    select a.invitation_id into v_invitation_n from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 't25-notes@test.local', null) a;
    select a.invitation_id into v_invitation_n2 from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000002', 't25-notes@test.local', null) a;
    select a.invitation_id into v_invitation_p from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 't25-parent@test.local', null) a;
    select a.invitation_id into v_invitation_ax from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 't25-autre-admin@test.local', null) a;
    select a.invitation_id into v_invitation_u from public.ajouter_professeur_classe(
        'd2520000-0000-4000-8000-000000000001', 't25-nonverifie@test.local', null) a;

    -- 5. L'admin liste les invitations en attente de la classe.
    select count(*) into v_nombre
      from public.lister_invitations_professeur_classe('d2520000-0000-4000-8000-000000000001');
    if v_nombre <> 6 then raise exception '5 : 6 invitations attendues (%).', v_nombre; end if;

    -- 13. Un professeur ne peut pas annuler ; l'admin oui.
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    v_refusee := false;
    begin
        perform public.annuler_invitation_professeur(v_invitation_inconnu);
    exception when insufficient_privilege then v_refusee := true;
    end;
    if not v_refusee then raise exception '13 : un professeur a annule une invitation.'; end if;
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    perform public.annuler_invitation_professeur(v_invitation_inconnu);
    select count(*) into v_nombre
      from public.lister_invitations_professeur_classe('d2520000-0000-4000-8000-000000000001');
    if v_nombre <> 5 then raise exception '13 : annulation non prise en compte (%).', v_nombre; end if;

    -- 6. Un tiers ne voit ni n'accepte l'invitation d'autrui.
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000006","role":"authenticated"}', true);
    select count(*) into v_nombre from public.lister_invitations_professeur_recues();
    if v_nombre <> 0 then raise exception '6 : un tiers voit des invitations.'; end if;
    v_refusee := false;
    begin
        perform public.accepter_invitation_professeur(v_invitation_b);
    exception when no_data_found then v_refusee := true;
    end;
    if not v_refusee then raise exception '6 : un tiers a accepte l''invitation.'; end if;

    -- 7. L'eleve vierge accepte et devient professeur de la classe.
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000003","role":"authenticated"}', true);
    select count(*) into v_nombre from public.lister_invitations_professeur_recues() r
     where r.classe_nom = '5e A' and r.etablissement_nom = 'Ecole T25' and r.specialite = 'SVT';
    if v_nombre <> 1 then raise exception '7 : invitation recue introuvable.'; end if;
    if public.accepter_invitation_professeur(v_invitation_b) is null then
        raise exception '7 : acceptation sans professeur.';
    end if;
    if public.current_user_role() <> 'professeur' then
        raise exception '7 : le role n''est pas professeur.';
    end if;
    if not public.can_manage_class('d2520000-0000-4000-8000-000000000001') then
        raise exception '7 : le nouveau professeur ne gere pas sa classe.';
    end if;

    -- 8. Une invitation acceptee ne se rejoue pas.
    v_refusee := false;
    begin
        perform public.accepter_invitation_professeur(v_invitation_b);
    exception when object_not_in_prerequisite_state then v_refusee := true;
    end;
    if not v_refusee then raise exception '8 : invitation acceptee deux fois.'; end if;

    -- 9. Un eleve avec des donnees doit utiliser une autre adresse (PT409).
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000004","role":"authenticated"}', true);
    v_refusee := false;
    begin
        perform public.accepter_invitation_professeur(v_invitation_n);
    exception when sqlstate 'PT409' then v_refusee := true;
    end;
    if not v_refusee then raise exception '9 : eleve avec notes converti.'; end if;
    if public.current_user_role() <> 'eleve' then raise exception '9 : role modifie.'; end if;

    -- 12. Il peut refuser une invitation ; l'autre reste en attente.
    perform public.refuser_invitation_professeur(v_invitation_n2);
    select count(*) into v_nombre from public.lister_invitations_professeur_recues();
    if v_nombre <> 1 then raise exception '12 : refus mal pris en compte (%).', v_nombre; end if;

    -- 10. Un parent et 11. un admin d'une autre ecole : PT409.
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000005","role":"authenticated"}', true);
    v_refusee := false;
    begin
        perform public.accepter_invitation_professeur(v_invitation_p);
    exception when sqlstate 'PT409' then v_refusee := true;
    end;
    if not v_refusee then raise exception '10 : parent converti en professeur.'; end if;

    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000007","role":"authenticated"}', true);
    v_refusee := false;
    begin
        perform public.accepter_invitation_professeur(v_invitation_ax);
    exception when sqlstate 'PT409' then v_refusee := true;
    end;
    if not v_refusee then raise exception '11 : admin d''une autre ecole devenu professeur.'; end if;

    -- 15. Adresse non verifiee : rien de visible, acceptation refusee.
    perform set_config('request.jwt.claims',
        '{"sub":"d2500000-0000-4000-8000-000000000008","role":"authenticated"}', true);
    select count(*) into v_nombre from public.lister_invitations_professeur_recues();
    if v_nombre <> 0 then raise exception '15 : invitations visibles sans adresse verifiee.'; end if;
    v_refusee := false;
    begin
        perform public.accepter_invitation_professeur(v_invitation_u);
    exception when insufficient_privilege then v_refusee := true;
    end;
    if not v_refusee then raise exception '15 : acceptation sans adresse verifiee.'; end if;
end;
$$;

reset role;

do $$
begin
    if (select role::text from public.utilisateur
        where id = 'd2500000-0000-4000-8000-000000000005') <> 'parent'
       or (select role::text from public.utilisateur
        where id = 'd2500000-0000-4000-8000-000000000007') <> 'admin_etablissement' then
        raise exception '10/11 : un role a change.';
    end if;
    if exists (select 1 from public.professeur
               where utilisateur_id in ('d2500000-0000-4000-8000-000000000004',
                                        'd2500000-0000-4000-8000-000000000005',
                                        'd2500000-0000-4000-8000-000000000007')) then
        raise exception '9-11 : une fiche professeur a ete creee malgre le refus.';
    end if;
end;
$$;

rollback;
