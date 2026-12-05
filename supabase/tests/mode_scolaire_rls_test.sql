-- A executer dans une base de test apres 0012 a 0016, jamais en production.
begin;

select plan(24);

insert into public.utilisateur (id, email, nom, prenom, role)
values
    ('a1000000-0000-4000-8000-000000000001', 'eleve-a@phase7.test', 'Eleve', 'A', 'eleve'),
    ('a1000000-0000-4000-8000-000000000002', 'eleve-b@phase7.test', 'Eleve', 'B', 'eleve'),
    ('a1000000-0000-4000-8000-000000000003', 'prof-a@phase7.test', 'Prof', 'A', 'professeur'),
    ('a1000000-0000-4000-8000-000000000004', 'prof-b@phase7.test', 'Prof', 'B', 'professeur'),
    ('a1000000-0000-4000-8000-000000000005', 'admin-a@phase7.test', 'Admin', 'A', 'admin_etablissement'),
    ('a1000000-0000-4000-8000-000000000006', 'admin-b@phase7.test', 'Admin', 'B', 'admin_etablissement');

insert into public.eleve (id, utilisateur_id)
values
    ('b1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001'),
    ('b1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000002');

insert into public.etablissement (id, nom, ville, admin_utilisateur_id)
values ('c1000000-0000-4000-8000-000000000001', 'Etablissement A', 'Paris',
        'a1000000-0000-4000-8000-000000000005');

insert into public.admin_etablissement_membre (
    etablissement_id, utilisateur_id, approuve_par_utilisateur_id
)
values (
    'c1000000-0000-4000-8000-000000000001',
    'a1000000-0000-4000-8000-000000000006',
    'a1000000-0000-4000-8000-000000000005'
);

insert into public.classe (id, etablissement_id, nom, niveau)
values ('d1000000-0000-4000-8000-000000000001',
        'c1000000-0000-4000-8000-000000000001', 'Classe A', 'College');

insert into public.professeur (id, utilisateur_id, etablissement_id)
values
    ('e1000000-0000-4000-8000-000000000001',
     'a1000000-0000-4000-8000-000000000003',
     'c1000000-0000-4000-8000-000000000001'),
    ('e1000000-0000-4000-8000-000000000002',
     'a1000000-0000-4000-8000-000000000004',
     'c1000000-0000-4000-8000-000000000001');

insert into public.professeur_classe (
    id, professeur_id, classe_id, etablissement_id
)
values (
    'f1000000-0000-4000-8000-000000000001',
    'e1000000-0000-4000-8000-000000000001',
    'd1000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001'
);

insert into public.matiere (id, nom)
values ('11000000-0000-4000-8000-000000000001', 'Matiere Phase 7');

insert into public.maquette_pedagogique (
    etablissement_id, classe_id, matiere_id, coefficient
)
values (
    'c1000000-0000-4000-8000-000000000001',
    'd1000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000001',
    1
);

insert into public.liaison_eleve_etablissement (
    id, eleve_id, etablissement_id, statut
)
values (
    '12000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001',
    'actif'
);

insert into public.invitation_eleve_etablissement (
    id, etablissement_id, classe_id, email_invite, expire_le,
    cree_par_utilisateur_id
)
values (
    '15000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001',
    'd1000000-0000-4000-8000-000000000001',
    'eleve-a@phase7.test',
    now() + interval '30 days',
    'a1000000-0000-4000-8000-000000000005'
);

insert into public.inscription_eleve_classe (
    id, liaison_id, classe_id, etablissement_id
)
values (
    '13000000-0000-4000-8000-000000000001',
    '12000000-0000-4000-8000-000000000001',
    'd1000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001'
);

insert into public.note (
    id, eleve_id, matiere_id, valeur, type_evaluation, inscription_id
)
values (
    '14000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000001',
    15,
    'devoir',
    '13000000-0000-4000-8000-000000000001'
);

create temporary table phase7_results (name text primary key, value integer);
grant insert, select on phase7_results to authenticated;

set local role authenticated;
select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{"role":"eleve"}}',
    true
);
insert into phase7_results
values
    ('student_a_note', (select count(*)::integer from public.note)),
    ('student_a_liaison',
        (select count(*)::integer from public.liaison_eleve_etablissement)),
    ('student_a_pending_invites',
        (select count(*)::integer from public.invitation_eleve_etablissement)),
    ('student_a_invitation_context',
        (select count(*)::integer from public.lister_invitations_scolaires())),
    ('student_a_cannot_write_personal',
        case when public.can_write_school_note(
            'b1000000-0000-4000-8000-000000000001', null
        ) then 0 else 1 end);

select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{"role":"eleve"}}',
    true
);
insert into phase7_results
values
    ('student_b_note', (select count(*)::integer from public.note)),
    ('student_b_can_write_personal',
        case when public.can_write_school_note(
            'b1000000-0000-4000-8000-000000000002', null
        ) then 1 else 0 end);

select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated","app_metadata":{"role":"professeur"}}',
    true
);
insert into phase7_results
values
    ('assigned_teacher_class',
        case when public.can_manage_class(
            'd1000000-0000-4000-8000-000000000001'
        ) then 1 else 0 end),
    ('assigned_teacher_note', (select count(*)::integer from public.note)),
    ('assigned_teacher_liaison',
        (select count(*)::integer from public.liaison_eleve_etablissement));

select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated","app_metadata":{"role":"professeur"}}',
    true
);
insert into phase7_results
values
    ('unassigned_teacher_class',
        case when public.can_manage_class(
            'd1000000-0000-4000-8000-000000000001'
        ) then 0 else 1 end),
    ('unassigned_teacher_managed_classes',
        (select count(*)::integer from public.lister_classes_scolaires_gerees())),
    ('unassigned_teacher_note', (select count(*)::integer from public.note));

select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000006","role":"authenticated","app_metadata":{"role":"admin_etablissement"}}',
    true
);
insert into phase7_results
values
    ('second_admin_class',
        case when public.can_manage_class(
            'd1000000-0000-4000-8000-000000000001'
        ) then 1 else 0 end),
    ('second_admin_liaison',
        (select count(*)::integer from public.liaison_eleve_etablissement));

select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000005","role":"authenticated","app_metadata":{"role":"admin_etablissement"}}',
    true
);
insert into phase7_results
values
    ('admin_invitation_context',
        (select count(*)::integer from public.lister_invitations_scolaires())),
    ('admin_managed_classes',
        (select count(*)::integer from public.lister_classes_scolaires_gerees()));
select public.revoke_school_link('12000000-0000-4000-8000-000000000001');

select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{"role":"eleve"}}',
    true
);
insert into phase7_results
values ('student_a_historical_note', (select count(*)::integer from public.note));

select set_config(
    'request.jwt.claims',
    '{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated","app_metadata":{"role":"professeur"}}',
    true
);
insert into phase7_results
values ('teacher_after_revocation', (select count(*)::integer from public.note));
reset role;

select is(
    (select count(*) from pg_class where oid in (
        'public.professeur_classe'::regclass,
        'public.invitation_eleve_etablissement'::regclass,
        'public.inscription_eleve_classe'::regclass,
        'public.type_evaluation_classe'::regclass,
        'public.admin_etablissement_membre'::regclass,
        'public.demande_admin_etablissement'::regclass,
        'public.admin_etablissement_onboarding'::regclass
    ) and relrowsecurity),
    7::bigint,
    'RLS est active sur chaque table scolaire et admin'
);
select ok(
    not has_table_privilege('anon', 'public.invitation_eleve_etablissement', 'SELECT')
    and not has_table_privilege('anon', 'public.inscription_eleve_classe', 'SELECT')
    and not has_table_privilege('anon', 'public.admin_etablissement_membre', 'SELECT')
    and not has_table_privilege('authenticated', 'public.admin_etablissement_membre', 'SELECT')
    and not has_table_privilege('anon', 'public.demande_admin_etablissement', 'SELECT')
    and not has_table_privilege('authenticated', 'public.demande_admin_etablissement', 'SELECT')
    and not has_table_privilege('anon', 'public.admin_etablissement_onboarding', 'SELECT')
    and not has_table_privilege('authenticated', 'public.admin_etablissement_onboarding', 'SELECT'),
    'les tables d''onboarding admin ne sont accessibles que par les RPC de confiance'
);
select is((select value from phase7_results where name = 'student_a_note'),
    1, 'l''eleve lit sa note officielle');
select is((select value from phase7_results where name = 'student_a_liaison'),
    1, 'l''eleve lit sa liaison sans recursivite RLS');
select is((select value from phase7_results where name = 'student_a_pending_invites'),
    0, 'un compte sans e-mail verifie ne voit pas l''invitation');
select is((select value from phase7_results where name = 'student_a_invitation_context'),
    0, 'un compte sans e-mail verifie ne recoit aucun contexte d''invitation');
select is((select value from phase7_results where name = 'student_b_note'),
    0, 'un autre eleve ne lit pas cette note');
select is((select value from phase7_results where name = 'student_a_cannot_write_personal'),
    1, 'un eleve lie ne peut pas saisir de note personnelle');
select is((select value from phase7_results where name = 'student_b_can_write_personal'),
    1, 'un eleve autonome conserve la saisie personnelle');
select is((select value from phase7_results where name = 'assigned_teacher_class'),
    1, 'le professeur affecte gere sa classe');
select is((select value from phase7_results where name = 'assigned_teacher_note'),
    1, 'le professeur affecte lit la note officielle');
select is((select value from phase7_results where name = 'assigned_teacher_liaison'),
    1, 'le professeur affecte lit la liaison sans recursivite RLS');
select is((select value from phase7_results where name = 'second_admin_class'),
    1, 'un second admin approuve gere la meme ecole');
select is((select value from phase7_results where name = 'second_admin_liaison'),
    1, 'un second admin lit les liaisons de son etablissement');
select is((select value from phase7_results where name = 'unassigned_teacher_class'),
    1, 'un professeur non affecte ne gere pas la classe');
select is((select value from phase7_results where name = 'unassigned_teacher_managed_classes'),
    0, 'un professeur non affecte ne voit pas les classes gerables');
select is((select value from phase7_results where name = 'unassigned_teacher_note'),
    0, 'un professeur non affecte ne lit pas la note');
select is((select value from phase7_results where name = 'student_a_historical_note'),
    1, 'l''eleve conserve la lecture de son historique apres revocation');
select is((select value from phase7_results where name = 'teacher_after_revocation'),
    0, 'la revocation coupe l''acces futur du professeur');
select is((select value from phase7_results where name = 'admin_invitation_context'),
    1, 'l''administration voit le contexte des invitations de son etablissement');
select is((select value from phase7_results where name = 'admin_managed_classes'),
    1, 'l''administration voit ses classes gerables');
select ok(
    exists (
        select 1 from pg_proc
        where oid = 'public.accept_school_invitation(uuid)'::regprocedure
          and prosecdef
    )
    and has_function_privilege(
        'authenticated', 'public.accept_school_invitation(uuid)', 'EXECUTE'
    )
    and not has_function_privilege(
        'anon', 'public.accept_school_invitation(uuid)', 'EXECUTE'
    ),
    'l''acceptation est une RPC privee reservee aux utilisateurs authentifies'
);
select ok(
    exists (
        select 1 from pg_trigger
        where tgrelid = 'public.note'::regclass
          and tgname = 'trg_valider_note_source_scolaire'
          and not tgisinternal
    )
    and not has_function_privilege(
        'authenticated', 'public.valider_note_source_scolaire()', 'EXECUTE'
    ),
    'le controle de provenance est impose par un trigger non appelable directement'
);
select ok(
    exists (
        select 1 from pg_policies
        where schemaname = 'public'
          and tablename = 'note'
          and policyname = 'note_insert'
          and position('can_write_school_note' in lower(with_check)) > 0
    ),
    'la policy d''insertion des notes utilise le controle par source'
);

select * from finish();
rollback;
