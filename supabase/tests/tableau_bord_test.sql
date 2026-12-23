-- Regression 0041 : tableau de bord de l'etablissement.
-- A executer apres 0044 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 surveillant, 3 autre directeur, 4 professeur, 5 a 9 eleves.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4100000-0000-4000-8000-00000000000' || n)::uuid, 't41-' || n || '@test.local', now(), '{}'
  from generate_series(1, 9) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4100000-0000-4000-8000-000000000001', 'd4100000-0000-4000-8000-000000000002', 'd4100000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id = 'd4100000-0000-4000-8000-000000000004';
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4110000-0000-4000-8000-000000000001', 'Ecole T41', 'Ville', 'ceg', 'd4100000-0000-4000-8000-000000000001'),
    ('d4110000-0000-4000-8000-000000000002', 'Autre T41', 'Ville', 'ceg', 'd4100000-0000-4000-8000-000000000003');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4110000-0000-4000-8000-000000000001', 'd4100000-0000-4000-8000-000000000002', 'd4100000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4120000-0000-4000-8000-000000000001', 'd4110000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d4120000-0000-4000-8000-000000000002', 'd4110000-0000-4000-8000-000000000001', '6e B', '6e'),
    ('d4120000-0000-4000-8000-000000000003', 'd4110000-0000-4000-8000-000000000002', '6e Z', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4130000-0000-4000-8000-000000000001', 'd4100000-0000-4000-8000-000000000004', 'd4110000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal) values
    ('d4130000-0000-4000-8000-000000000001', 'd4120000-0000-4000-8000-000000000001', 'd4110000-0000-4000-8000-000000000001', true);
insert into public.matiere (id, nom, code) values
    ('d4140000-0000-4000-8000-000000000001', 'Maths T41', 'T41M'),
    ('d4140000-0000-4000-8000-000000000002', 'Francais T41', 'T41F'),
    ('d4140000-0000-4000-8000-000000000003', 'SVT T41', 'T41S');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd4110000-0000-4000-8000-000000000001', 'd4120000-0000-4000-8000-000000000001',
       ('d4140000-0000-4000-8000-00000000000' || n)::uuid, n + 1
  from generate_series(1, 3) n;
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin) values
    ('d4150000-0000-4000-8000-000000000002', 'd4120000-0000-4000-8000-000000000001', 'T2', '2027-01-05', '2027-03-31'),
    ('d4150000-0000-4000-8000-000000000001', 'd4120000-0000-4000-8000-000000000001', 'T1', '2026-09-14', '2026-12-20');

-- Eleves 5, 6, 7 inscrits en 6e A ; 8 inscrit puis parti ; 9 demande a entrer.
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4160000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd4110000-0000-4000-8000-000000000001', 'actif'
  from generate_series(5, 8) n
  join public.eleve e on e.utilisateur_id = ('d4100000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4170000-0000-4000-8000-00000000000' || n)::uuid, ('d4160000-0000-4000-8000-00000000000' || n)::uuid,
       'd4120000-0000-4000-8000-000000000001', 'd4110000-0000-4000-8000-000000000001', 'actif'
  from generate_series(5, 8) n;
-- 5 : maths (12 x1, 6 x2) = 8, francais 15, toutes au T1 sauf francais au T2.
-- 6 : maths 16 au T1. 7 : aucune note. 8 : 0 en maths, mais parti.
insert into public.note (eleve_id, inscription_id, matiere_id, trimestre_id, valeur, coefficient)
select l.eleve_id, x.i, x.m, x.t, x.v, x.c
  from (values
    ('d4170000-0000-4000-8000-000000000005'::uuid, 'd4140000-0000-4000-8000-000000000001'::uuid, 'd4150000-0000-4000-8000-000000000001'::uuid, 12, 1),
    ('d4170000-0000-4000-8000-000000000005', 'd4140000-0000-4000-8000-000000000001', 'd4150000-0000-4000-8000-000000000001', 6, 2),
    ('d4170000-0000-4000-8000-000000000005', 'd4140000-0000-4000-8000-000000000002', 'd4150000-0000-4000-8000-000000000002', 15, 1),
    ('d4170000-0000-4000-8000-000000000006', 'd4140000-0000-4000-8000-000000000001', 'd4150000-0000-4000-8000-000000000001', 16, 1),
    ('d4170000-0000-4000-8000-000000000008', 'd4140000-0000-4000-8000-000000000001', 'd4150000-0000-4000-8000-000000000001', 0, 1)
  ) x (i, m, t, v, c)
  join public.inscription_eleve_classe i on i.id = x.i
  join public.liaison_eleve_etablissement l on l.id = i.liaison_id;
update public.liaison_eleve_etablissement set statut = 'inactif', date_fin = current_date
 where id = 'd4160000-0000-4000-8000-000000000008';
insert into public.liste_eleve (classe_id, nom, prenom, inscription_id) values
    ('d4120000-0000-4000-8000-000000000001', 'TEST', 'Entre', 'd4170000-0000-4000-8000-000000000005'),
    ('d4120000-0000-4000-8000-000000000001', 'TEST', 'Attendu', null);
insert into public.demande_classe (classe_id, eleve_id, created_at)
select 'd4120000-0000-4000-8000-000000000001', e.id, x.quand
  from (values ('d4100000-0000-4000-8000-000000000009'::uuid, now()),
               ('d4100000-0000-4000-8000-000000000008', now() - interval '40 days')) x (u, quand)
  join public.eleve e on e.utilisateur_id = x.u;

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4100000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;

set local role authenticated;
do $$
declare
    e constant uuid := 'd4110000-0000-4000-8000-000000000001';
    r record;
    n integer;
begin
    -- 1 : annee entiere. Depuis 0044, ces notes sans evaluation ne font plus de moyenne
    -- (voir moyennes_officielles_test.sql).
    perform pg_temp.compte(1);
    select * into r from public.tableau_bord_etablissement(e) t where t.nom = '6e A';
    if (r.effectif, r.a_rejoindre, r.demandes, r.professeur_principal, r.nb_professeurs, r.nb_matieres)
       is distinct from (3, 1, 1, 'Prof TEST', 1, 3) then
        raise exception '1 effectifs : %', r;
    end if;
    if (r.nb_notes, r.eleves_notes, r.sous_moyenne, r.moyenne) is distinct from (4, 0, 0, null::numeric)
       or r.matieres_sans_note <> array['SVT T41'] then
        raise exception '1 moyennes : %', r;
    end if;

    -- 2 : premiere periode, dans l'ordre des dates.
    select * into r from public.tableau_bord_etablissement(e, 1) t where t.nom = '6e A';
    if (r.nb_notes, r.eleves_notes, r.sous_moyenne, r.moyenne) is distinct from (3, 0, 0, null::numeric)
       or r.matieres_sans_note <> array['Francais T41', 'SVT T41'] then
        raise exception '2 : %', r;
    end if;

    -- 3 : classe vide presente ; classe d'une autre ecole absente.
    select * into r from public.tableau_bord_etablissement(e) t where t.nom = '6e B';
    if (r.effectif, r.nb_matieres, r.nb_professeurs, r.eleves_notes) is distinct from (0, 0, 0, 0)
       or r.professeur_principal is not null or r.moyenne is not null
       or r.matieres_sans_note is distinct from array[]::text[] then
        raise exception '3 vide : %', r;
    end if;
    select count(*) into n from public.tableau_bord_etablissement(e);
    if n <> 2 then raise exception '3 classes : %', n; end if;

    -- 4 : le surveillant voit les chiffres, pas les demandes d'entree.
    perform pg_temp.compte(2);
    select * into r from public.tableau_bord_etablissement(e) t where t.nom = '6e A';
    if r.effectif <> 3 or r.demandes is not null then raise exception '4 : %', r; end if;

    -- 5 : autre ecole, professeur et eleve refuses.
    for n in 3..5 loop
        perform pg_temp.compte(n);
        begin
            perform * from public.tableau_bord_etablissement(e);
            raise exception '5 : compte % accepte', n;
        exception when sqlstate 'PT403' then null;
        end;
    end loop;
end;
$$;
reset role;

do $$
begin
    if has_function_privilege('anon', 'public.tableau_bord_etablissement(uuid, integer)', 'execute')
       or (select p.provolatile from pg_proc p
            where p.oid = 'public.tableau_bord_etablissement(uuid, integer)'::regprocedure) <> 's' then
        raise exception '6 : droits ou volatilite incorrects.';
    end if;
end;
$$;

rollback;
