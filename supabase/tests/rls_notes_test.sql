-- Regression RLS des notes (modele 0013+) :
--  * un eleve A ne lit aucune note d'un eleve B ;
--  * l'admin de l'etablissement lie a B lit la note officielle de B
--    (rattachee a une inscription), mais pas ses notes personnelles ;
--  * l'admin d'un autre etablissement ne lit rien.
-- Donnees fictives annulees par le rollback final. Succes : aucune erreur.
begin;

insert into public.utilisateur (id, email, nom, prenom, role) values
    ('aaaaaaaa-0000-4000-8000-00000000000a', 'eleve.a@rls.test', 'Alpha', 'A', 'eleve'),
    ('bbbbbbbb-0000-4000-8000-00000000000b', 'eleve.b@rls.test', 'Beta', 'B', 'eleve'),
    ('cccccccc-0000-4000-8000-00000000000c', 'admin.c@rls.test', 'Gamma', 'C', 'admin_etablissement'),
    ('dddddddd-0000-4000-8000-00000000000d', 'admin.d@rls.test', 'Delta', 'D', 'admin_etablissement');
insert into public.eleve (id, utilisateur_id) values
    ('a0000000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a'),
    ('b0000000-0000-4000-8000-00000000000b', 'bbbbbbbb-0000-4000-8000-00000000000b');
insert into public.etablissement (id, nom, ville, admin_utilisateur_id) values
    ('e0000000-0000-4000-8000-00000000000c', 'Lycee C', 'Paris', 'cccccccc-0000-4000-8000-00000000000c'),
    ('e0000000-0000-4000-8000-00000000000d', 'Lycee D', 'Lyon', 'dddddddd-0000-4000-8000-00000000000d');
insert into public.classe (id, etablissement_id, nom, niveau)
values ('c0000000-0000-4000-8000-00000000000c', 'e0000000-0000-4000-8000-00000000000c', '2nde 1', '2nde');
insert into public.matiere (id, nom, code)
values ('f0000000-0000-4000-8000-000000000001', 'Mathematiques RLS', 'RLSMAT');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id)
values ('e0000000-0000-4000-8000-00000000000c', 'c0000000-0000-4000-8000-00000000000c',
        'f0000000-0000-4000-8000-000000000001');

-- Note personnelle de B saisie avant sa liaison scolaire.
insert into public.note (eleve_id, matiere_id, valeur, commentaire)
values ('b0000000-0000-4000-8000-00000000000b', 'f0000000-0000-4000-8000-000000000001', 12, 'perso B');

insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
values ('10000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-00000000000b',
        'e0000000-0000-4000-8000-00000000000c', 'actif');
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id)
values ('20000000-0000-4000-8000-00000000000b', '10000000-0000-4000-8000-00000000000b',
        'c0000000-0000-4000-8000-00000000000c', 'e0000000-0000-4000-8000-00000000000c');
-- Note officielle de B.
insert into public.note (eleve_id, matiere_id, valeur, commentaire, inscription_id)
values ('b0000000-0000-4000-8000-00000000000b', 'f0000000-0000-4000-8000-000000000001', 15.5,
        'officielle B', '20000000-0000-4000-8000-00000000000b');

set local role authenticated;

do $$
declare
    v_nombre integer;
begin
    -- Eleve A
    perform set_config('request.jwt.claims',
        '{"sub":"aaaaaaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note
     where eleve_id = 'b0000000-0000-4000-8000-00000000000b';
    if v_nombre <> 0 then
        raise exception 'L''eleve A lit % note(s) de B.', v_nombre;
    end if;

    -- Eleve B lit ses deux notes.
    perform set_config('request.jwt.claims',
        '{"sub":"bbbbbbbb-0000-4000-8000-00000000000b","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note;
    if v_nombre <> 2 then
        raise exception 'L''eleve B doit lire ses 2 notes (%).', v_nombre;
    end if;

    -- Admin C (etablissement lie) : la note officielle seulement.
    perform set_config('request.jwt.claims',
        '{"sub":"cccccccc-0000-4000-8000-00000000000c","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note
     where eleve_id = 'b0000000-0000-4000-8000-00000000000b';
    if v_nombre <> 1 then
        raise exception 'L''admin lie doit lire 1 note officielle (%).', v_nombre;
    end if;
    if exists (select 1 from public.note where commentaire = 'perso B') then
        raise exception 'L''admin lie lit une note personnelle de B.';
    end if;

    -- Admin D (autre etablissement) : rien.
    perform set_config('request.jwt.claims',
        '{"sub":"dddddddd-0000-4000-8000-00000000000d","role":"authenticated"}', true);
    select count(*) into v_nombre from public.note;
    if v_nombre <> 0 then
        raise exception 'Un admin d''un autre etablissement lit % note(s).', v_nombre;
    end if;
end;
$$;

rollback;
