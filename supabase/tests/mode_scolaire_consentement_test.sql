-- Verifie que les tables fondatrices restent fermees avant l'activation des
-- policies et du flux de consentement.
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

select ok(
    not has_table_privilege(
        'authenticated', 'public.professeur_classe', 'SELECT,INSERT,UPDATE,DELETE'
    )
    and not has_table_privilege(
        'authenticated', 'public.invitation_eleve_etablissement', 'SELECT,INSERT,UPDATE,DELETE'
    )
    and not has_table_privilege(
        'authenticated', 'public.inscription_eleve_classe', 'SELECT,INSERT,UPDATE,DELETE'
    )
    and not has_table_privilege(
        'authenticated', 'public.type_evaluation_classe', 'SELECT,INSERT,UPDATE,DELETE'
    ),
    'authenticated ne peut pas acceder aux tables avant les policies'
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
    not exists (
        select 1 from pg_policies
        where schemaname = 'public'
          and tablename in (
              'professeur_classe',
              'invitation_eleve_etablissement',
              'inscription_eleve_classe',
              'type_evaluation_classe'
          )
    ),
    'aucune policy ne donne encore acces aux nouvelles tables'
);

select * from finish();
rollback;
