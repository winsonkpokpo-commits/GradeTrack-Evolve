-- A executer hors production apres 0018, 0019 et 0020.
begin;

select plan(21);

insert into public.utilisateur (id, email, nom, prenom, role)
values
    ('b3000000-0000-4000-8000-000000000001', 'eleve-parent@test.local', 'Eleve', 'A', 'eleve'),
    ('b3000000-0000-4000-8000-000000000002', 'parent-a@test.local', 'Parent', 'A', 'parent'),
    ('b3000000-0000-4000-8000-000000000003', 'parent-b@test.local', 'Parent', 'B', 'parent'),
    ('b3000000-0000-4000-8000-000000000004', 'parent-c@test.local', 'Parent', 'C', 'parent');

insert into public.eleve (id, utilisateur_id)
values ('c3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001');

insert into public.matiere (id, nom)
values ('c4000000-0000-4000-8000-000000000001', 'Matiere test');

insert into public.note (eleve_id, matiere_id, valeur)
values (
    'c3000000-0000-4000-8000-000000000001',
    'c4000000-0000-4000-8000-000000000001',
    12
);

insert into public.parent (utilisateur_id, eleve_id, lien, statut)
values (
    'b3000000-0000-4000-8000-000000000002',
    'c3000000-0000-4000-8000-000000000001',
    'tuteur',
    'en_attente'
), (
    'b3000000-0000-4000-8000-000000000003',
    'c3000000-0000-4000-8000-000000000001',
    'mere',
    'en_attente'
), (
    'b3000000-0000-4000-8000-000000000004',
    'c3000000-0000-4000-8000-000000000001',
    'autre',
    'en_attente'
);

set local role authenticated;
select set_config(
    'request.jwt.claims',
    '{"sub":"b3000000-0000-4000-8000-000000000001","role":"authenticated"}',
    true
);

select is(
    (select count(*) from public.lister_demandes_parent_eleve()),
    3::bigint,
    'l eleve voit les demandes en attente sans les activer'
);

select ok(
    public.activer_lien_parent(
        'c3000000-0000-4000-8000-000000000001',
        'b3000000-0000-4000-8000-000000000002'
    ),
    'l eleve peut accepter un lien parent precis'
);

select ok(
    public.activer_lien_parent(
        'c3000000-0000-4000-8000-000000000001',
        'b3000000-0000-4000-8000-000000000003'
    ),
    'l eleve peut accepter une autre demande separement'
);

reset role;
select is(
    (select count(*) from public.parent where statut = 'actif'),
    2::bigint,
    'les liens sont actives individuellement'
);

set local role authenticated;
select set_config(
    'request.jwt.claims',
    '{"sub":"b3000000-0000-4000-8000-000000000002","role":"authenticated"}',
    true
);

select is(
    (select count(*) from public.lister_eleves_parent()),
    1::bigint,
    'le parent lie et consentant voit son eleve'
);

select is(
    (select count(*) from public.note
     where eleve_id = 'c3000000-0000-4000-8000-000000000001'),
    1::bigint,
    'le parent consentant peut lire les notes via la policy RLS'
);

select set_config(
    'request.jwt.claims',
    '{"sub":"b3000000-0000-4000-8000-000000000004","role":"authenticated"}',
    true
);

select lives_ok(
    $$ update public.parent
       set statut = 'actif', consenti_le = now(), revoque_le = null
       where utilisateur_id = auth.uid()
         and eleve_id = 'c3000000-0000-4000-8000-000000000001' $$,
    'un parent ne peut pas activer son propre lien par UPDATE direct'
);

select is(
    (select statut from public.parent
     where utilisateur_id = auth.uid()
       and eleve_id = 'c3000000-0000-4000-8000-000000000001'),
    'en_attente',
    'le lien reste en attente apres la tentative d auto-activation'
);

select is(
    (select count(*) from public.lister_eleves_parent()),
    0::bigint,
    'un parent en attente ne voit aucun eleve'
);

select is(
    (select count(*) from public.note
     where eleve_id = 'c3000000-0000-4000-8000-000000000001'),
    0::bigint,
    'un parent en attente ne peut pas lire les notes via RLS'
);

select set_config(
    'request.jwt.claims',
    '{"sub":"b3000000-0000-4000-8000-000000000002","role":"authenticated"}',
    true
);

select ok(
    public.revoquer_lien_parent('c3000000-0000-4000-8000-000000000001'),
    'le parent peut revoquer son propre lien'
);

select is(
    (select count(*) from public.note
     where eleve_id = 'c3000000-0000-4000-8000-000000000001'),
    0::bigint,
    'la revocation coupe immediatement la lecture RLS des notes'
);

select lives_ok(
    $$ delete from public.parent
       where utilisateur_id = auth.uid()
         and eleve_id = 'c3000000-0000-4000-8000-000000000001' $$,
    'un parent ne peut pas supprimer directement son historique de lien'
);

reset role;
select ok(
    exists (
        select 1
        from public.parent
        where utilisateur_id = 'b3000000-0000-4000-8000-000000000002'
          and eleve_id = 'c3000000-0000-4000-8000-000000000001'
          and statut = 'revoque'
    ),
    'la suppression directe ne peut pas effacer l historique de consentement'
);

select is(
    (select count(*) from public.parent where statut = 'actif'),
    1::bigint,
    'la revocation parent cible le seul lien actif'
);

set local role authenticated;
select ok(
    not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
          and tablename = 'parent'
          and policyname in ('parent_insert', 'parent_update', 'parent_delete')
    ),
    'les liens parent ne sont pas modifiables directement via RLS'
);

select ok(
    exists (
        select 1
        from pg_proc
        where oid = 'public.is_parent_of_student(uuid)'::regprocedure
          and position('statut = ''actif''' in lower(prosrc)) > 0
    ),
    'is_parent_of_student exige un lien actif'
);

select ok(
    has_function_privilege('authenticated', 'public.lister_eleves_parent()', 'EXECUTE'),
    'authenticated peut appeler le RPC parent'
);

select ok(
    has_function_privilege(
        'authenticated',
        'public.creer_demande_lien_parent(text,text)',
        'EXECUTE'
    ),
    'authenticated peut demander un lien Parent'
);

select set_config(
    'request.jwt.claims',
    '{"sub":"b3000000-0000-4000-8000-000000000001","role":"authenticated"}',
    true
);

select ok(
    public.revoquer_lien_parent('c3000000-0000-4000-8000-000000000001'),
    'l eleve peut revoquer ses liens parent actifs'
);

reset role;
select is(
    (select count(*) from public.parent where statut = 'actif'),
    0::bigint,
    'la revocation par l eleve coupe tous les liens actifs'
);

select * from finish();
rollback;
