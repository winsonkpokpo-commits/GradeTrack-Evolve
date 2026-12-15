-- A executer dans une base de test apres 0012 a 0017, jamais en production.
begin;

select plan(8);

insert into public.utilisateur (id, email, nom, prenom, role)
values
    ('a2000000-0000-4000-8000-000000000001', 'eleve-p7@test.local', 'Martin', 'Lina', 'eleve'),
    ('a2000000-0000-4000-8000-000000000002', 'prof-p7@test.local', 'Durand', 'Paul', 'eleve'),
    ('a2000000-0000-4000-8000-000000000003', 'admin-p7@test.local', 'Bernard', 'Claire', 'admin_etablissement');

insert into public.eleve (id, utilisateur_id)
values
    ('b2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001'),
    ('b2000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000002');

insert into public.etablissement (id, nom, ville, admin_utilisateur_id)
values ('c2000000-0000-4000-8000-000000000001', 'Lycee P7', 'Lyon', 'a2000000-0000-4000-8000-000000000003');

insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id)
values ('c2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000003', 'a2000000-0000-4000-8000-000000000003');

insert into public.classe (id, etablissement_id, nom, niveau)
values ('d2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', '1ere S1', '1ere');

insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
values ('12200000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', 'actif');

insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
values ('13200000-0000-4000-8000-000000000001', '12200000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', 'actif');

set local role authenticated;
select set_config(
    'request.jwt.claims',
    '{"sub":"a2000000-0000-4000-8000-000000000003","role":"authenticated"}',
    true
);

select ok(
    (select count(*) from public.lister_etablissements_admin()) = 1,
    'l''admin liste son etablissement'
);

select ok(
    public.assigner_professeur_classe(
        'd2000000-0000-4000-8000-000000000001',
        'prof-p7@test.local',
        'Mathematiques'
    ) is not null,
    'l''admin affecte un professeur a la classe'
);

select ok(
    (select count(*) from public.lister_eleves_classe_scolaire('d2000000-0000-4000-8000-000000000001')) = 1,
    'l''admin liste les eleves consentis de la classe'
);

select set_config(
    'request.jwt.claims',
    '{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}',
    true
);

select ok(
    (select count(*) from public.lister_eleves_classe_scolaire('d2000000-0000-4000-8000-000000000001')) = 1,
    'le professeur affecte voit les eleves consentis de sa classe'
);

select throws_ok(
    $$ select public.assigner_professeur_classe('d2000000-0000-4000-8000-000000000001', 'eleve-p7@test.local', null) $$,
    '42501',
    null,
    'un professeur ne peut pas affecter un autre professeur'
);

select set_config(
    'request.jwt.claims',
    '{"sub":"a2000000-0000-4000-8000-000000000001","role":"authenticated"}',
    true
);

select throws_ok(
    $$ select * from public.lister_eleves_classe_scolaire('d2000000-0000-4000-8000-000000000001') $$,
    '42501',
    null,
    'un eleve ne peut pas lister les inscrits de la classe'
);

select ok(
    exists (
        select 1 from pg_proc
        where oid = 'public.assigner_professeur_classe(uuid,text,text)'::regprocedure
          and prosecdef
    ),
    'assigner_professeur_classe est SECURITY DEFINER'
);

select ok(
    exists (
        select 1 from pg_policies
        where schemaname = 'public'
          and tablename = 'classe'
          and policyname = 'classe_insert'
          and position('is_establishment_admin' in lower(with_check)) > 0
    ),
    'classe_insert requiert is_establishment_admin'
);

select * from finish();
rollback;
