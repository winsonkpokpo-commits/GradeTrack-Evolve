-- Verifie les fondations du mode scolaire consenti (0012) telles que durcies
-- par 0013 : RLS active, contraintes d'etablissement, ecritures via RPC.
begin;

select plan(8);

select ok(
    to_regclass('public.professeur_classe') is not null
    and to_regclass('public.invitation_eleve_etablissement') is not null
    and to_regclass('public.inscription_eleve_classe') is not null
    and to_regclass('public.type_evaluation_classe') is not null,
    'les tables d''affectation, invitation, inscription et evaluation existent'
);

select ok(
    (
        select count(*) = 4
        from pg_class
        where oid in (
            'public.professeur_classe'::regclass,
            'public.invitation_eleve_etablissement'::regclass,
            'public.inscription_eleve_classe'::regclass,
            'public.type_evaluation_classe'::regclass
        )
          and relrowsecurity
    ),
    'RLS est active sur chaque nouvelle table'
);

-- Depuis 0013 : lecture via RLS, mais aucune ecriture directe sur les
-- inscriptions ni modification/suppression directe des invitations (RPC seulement).
select ok(
    not has_table_privilege(
        'authenticated', 'public.inscription_eleve_classe', 'INSERT,UPDATE,DELETE'
    )
    and not has_table_privilege(
        'authenticated', 'public.invitation_eleve_etablissement', 'UPDATE,DELETE'
    ),
    'authenticated ne modifie inscriptions et invitations que via les RPC'
);

select ok(
    not has_table_privilege(
        'anon', 'public.professeur_classe', 'SELECT,INSERT,UPDATE,DELETE'
    )
    and not has_table_privilege(
        'anon', 'public.invitation_eleve_etablissement', 'SELECT,INSERT,UPDATE,DELETE'
    )
    and not has_table_privilege(
        'anon', 'public.inscription_eleve_classe', 'SELECT,INSERT,UPDATE,DELETE'
    )
    and not has_table_privilege(
        'anon', 'public.type_evaluation_classe', 'SELECT,INSERT,UPDATE,DELETE'
    ),
    'anon ne possede aucun privilege sur les tables fondees'
);

select ok(
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public'
          and table_name = 'note'
          and column_name = 'inscription_id'
    )
    and exists (
        select 1 from pg_constraint
        where conrelid = 'public.note'::regclass
          and conname = 'note_inscription_id_fkey'
    ),
    'une note peut conserver sa provenance par inscription'
);

select ok(
    exists (
        select 1 from pg_constraint
        where conrelid = 'public.professeur_classe'::regclass
          and conname = 'professeur_classe_professeur_fk'
    )
    and exists (
        select 1 from pg_constraint
        where conrelid = 'public.professeur_classe'::regclass
          and conname = 'professeur_classe_classe_fk'
    ),
    'une affectation professeur-classe reste dans le meme etablissement'
);

select ok(
    exists (
        select 1 from pg_constraint
        where conrelid = 'public.invitation_eleve_etablissement'::regclass
          and conname = 'invitation_classe_etablissement_fk'
    )
    and exists (
        select 1 from pg_constraint
        where conrelid = 'public.inscription_eleve_classe'::regclass
          and conname = 'inscription_liaison_etablissement_fk'
    )
    and exists (
        select 1 from pg_constraint
        where conrelid = 'public.inscription_eleve_classe'::regclass
          and conname = 'inscription_classe_etablissement_fk'
    ),
    'invitation et inscription sont contraintes a leur etablissement'
);

select ok(
    (select bool_and(c.relrowsecurity)
       from pg_class c
      where c.oid in (
          'public.professeur_classe'::regclass,
          'public.invitation_eleve_etablissement'::regclass,
          'public.inscription_eleve_classe'::regclass,
          'public.type_evaluation_classe'::regclass
      )),
    'la RLS est active sur toutes les tables du mode scolaire'
);

select * from finish();
rollback;
