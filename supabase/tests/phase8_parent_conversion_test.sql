-- A executer hors production apres les migrations Phase 8 jusqu'a 0020.
begin;

select plan(6);

insert into auth.users (
    id,
    email,
    raw_user_meta_data,
    raw_app_meta_data,
    email_confirmed_at
)
values
    (
        'a4000000-0000-4000-8000-000000000001',
        'phase8-enfant@test.local',
        '{"nom":"Eleve","prenom":"Cible"}',
        '{"provider":"google","providers":["google"]}',
        now()
    ),
    (
        'a4000000-0000-4000-8000-000000000002',
        'phase8-parent-vierge@test.local',
        '{"nom":"Parent","prenom":"Vierge"}',
        '{"provider":"google","providers":["google"]}',
        now()
    ),
    (
        'a4000000-0000-4000-8000-000000000003',
        'phase8-parent-note@test.local',
        '{"nom":"Parent","prenom":"Note"}',
        '{"provider":"google","providers":["google"]}',
        now()
    ),
    (
        'a4000000-0000-4000-8000-000000000004',
        'phase8-parent-trimestre@test.local',
        '{"nom":"Parent","prenom":"Trimestre"}',
        '{"provider":"google","providers":["google"]}',
        now()
    ),
    (
        'a4000000-0000-4000-8000-000000000005',
        'phase8-parent-ecole@test.local',
        '{"nom":"Parent","prenom":"Ecole"}',
        '{"provider":"google","providers":["google"]}',
        now()
    );

insert into public.invitation_parent (eleve_id, email_parent, lien)
select e.id, invite.email_parent, 'autre'
from public.eleve e
cross join (
    values
        ('phase8-parent-vierge@test.local'),
        ('phase8-parent-note@test.local'),
        ('phase8-parent-trimestre@test.local'),
        ('phase8-parent-ecole@test.local')
) as invite(email_parent)
where e.utilisateur_id = 'a4000000-0000-4000-8000-000000000001';

insert into public.matiere (id, nom)
values ('a5000000-0000-4000-8000-000000000001', 'Matiere test');

insert into public.note (eleve_id, matiere_id, valeur)
select e.id, 'a5000000-0000-4000-8000-000000000001', 12
from public.eleve e
where e.utilisateur_id = 'a4000000-0000-4000-8000-000000000003';

insert into public.trimestre (eleve_id, nom)
select e.id, 'Trimestre test'
from public.eleve e
where e.utilisateur_id = 'a4000000-0000-4000-8000-000000000004';

insert into public.etablissement (id, nom, ville)
values ('a6000000-0000-4000-8000-000000000001', 'Etablissement test', 'Paris');

insert into public.liaison_eleve_etablissement (eleve_id, etablissement_id)
select e.id, 'a6000000-0000-4000-8000-000000000001'
from public.eleve e
where e.utilisateur_id = 'a4000000-0000-4000-8000-000000000005';

set local role authenticated;
select set_config(
    'request.jwt.claims',
    '{"sub":"a4000000-0000-4000-8000-000000000002","role":"authenticated"}',
    true
);

select is(
    public.reclamer_invitations_parent(),
    1,
    'un compte eleve vierge peut etre converti apres une invitation'
);

reset role;
select is(
    (select role::text from public.utilisateur
     where id = 'a4000000-0000-4000-8000-000000000002'),
    'parent',
    'le compte vierge obtient le role Parent'
);

set local role authenticated;
select set_config(
    'request.jwt.claims',
    '{"sub":"a4000000-0000-4000-8000-000000000003","role":"authenticated"}',
    true
);
select throws_ok(
    $$ select public.reclamer_invitations_parent() $$,
    'PT001',
    'Ce compte Eleve contient deja des donnees scolaires. Utilisez une adresse e-mail distincte pour le compte Parent.',
    'un compte avec une note ne peut pas etre converti'
);

select set_config(
    'request.jwt.claims',
    '{"sub":"a4000000-0000-4000-8000-000000000004","role":"authenticated"}',
    true
);
select throws_ok(
    $$ select public.reclamer_invitations_parent() $$,
    'PT001',
    'Ce compte Eleve contient deja des donnees scolaires. Utilisez une adresse e-mail distincte pour le compte Parent.',
    'un compte avec un trimestre ne peut pas etre converti'
);

select set_config(
    'request.jwt.claims',
    '{"sub":"a4000000-0000-4000-8000-000000000005","role":"authenticated"}',
    true
);
select throws_ok(
    $$ select public.reclamer_invitations_parent() $$,
    'PT001',
    'Ce compte Eleve contient deja des donnees scolaires. Utilisez une adresse e-mail distincte pour le compte Parent.',
    'un compte lie a un etablissement ne peut pas etre converti'
);

reset role;
select ok(
    exists (
        select 1
        from public.parent p
        join public.eleve e on e.id = p.eleve_id
        where p.utilisateur_id = 'a4000000-0000-4000-8000-000000000002'
          and p.statut = 'en_attente'
          and e.utilisateur_id = 'a4000000-0000-4000-8000-000000000001'
    ),
    'la conversion laisse la demande en attente du consentement de l eleve'
);

select * from finish();
rollback;
