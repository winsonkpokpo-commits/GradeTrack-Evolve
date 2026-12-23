-- Regression 0038 : annees scolaires et passage de classe.
-- A executer apres 0038 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 01 admin, 02 professeur, 03 S passe en 5e, 04 R redouble, 05 T sans classe,
-- 06 admin d'une autre ecole, 07 Q quitte l'ecole avant le passage.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d3800000-0000-4000-8000-00000000000' || n)::uuid, 't38-' || n || '@test.local', now(), '{}'
  from generate_series(1, 7) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d3800000-0000-4000-8000-000000000001', 'd3800000-0000-4000-8000-000000000006');
update public.utilisateur set role = 'professeur' where id = 'd3800000-0000-4000-8000-000000000002';
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d3810000-0000-4000-8000-000000000001', 'Ecole T38', 'Ville', 'ceg', 'd3800000-0000-4000-8000-000000000001'),
    ('d3810000-0000-4000-8000-000000000002', 'Autre T38', 'Ville', 'ceg', 'd3800000-0000-4000-8000-000000000006');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id) values
    ('d3810000-0000-4000-8000-000000000001', 'd3800000-0000-4000-8000-000000000001', 'd3800000-0000-4000-8000-000000000001'),
    ('d3810000-0000-4000-8000-000000000002', 'd3800000-0000-4000-8000-000000000006', 'd3800000-0000-4000-8000-000000000006');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d3820000-0000-4000-8000-000000000001', 'd3810000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d3820000-0000-4000-8000-000000000002', 'd3810000-0000-4000-8000-000000000001', '5e A', '5e'),
    ('d3820000-0000-4000-8000-000000000009', 'd3810000-0000-4000-8000-000000000002', '6e X', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d3830000-0000-4000-8000-000000000002', 'd3800000-0000-4000-8000-000000000002', 'd3810000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal) values
    ('d3830000-0000-4000-8000-000000000002', 'd3820000-0000-4000-8000-000000000001', 'd3810000-0000-4000-8000-000000000001', true);
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd3810000-0000-4000-8000-000000000001', 'd3820000-0000-4000-8000-000000000001', m.id, 3
  from public.matiere m where m.code = 'MAT';
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd3820000-0000-4000-8000-000000000001', m.id, 'd3830000-0000-4000-8000-000000000002'
  from public.matiere m where m.code = 'MAT';
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d3840000-0000-4000-8000-00000000000' || right(e.utilisateur_id::text, 1))::uuid, e.id,
       'd3810000-0000-4000-8000-000000000001', 'actif'
  from public.eleve e
 where e.utilisateur_id::text ~ '^d3800000-0000-4000-8000-00000000000[3457]$';
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id)
select ('d3850000-0000-4000-8000-00000000000' || right(l.id::text, 1))::uuid, l.id,
       'd3820000-0000-4000-8000-000000000001', l.etablissement_id
  from public.liaison_eleve_etablissement l where l.id::text like 'd3840000-%';
insert into public.note (id, eleve_id, inscription_id, matiere_id, valeur, coefficient, date_evaluation, type_evaluation)
select 'd3860000-0000-4000-8000-000000000003', l.eleve_id, 'd3850000-0000-4000-8000-000000000003',
       m.id, 12, 1, current_date, 'devoir'
  from public.liaison_eleve_etablissement l, public.matiere m
 where l.id = 'd3840000-0000-4000-8000-000000000003' and m.code = 'MAT';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d3800000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;
create function pg_temp.attendre(p_etape text, p_compte integer, p_sql text, p_attendu text)
returns void language plpgsql as $$
declare v_obtenu text := 'ok';
begin
    perform pg_temp.compte(p_compte);
    begin
        execute p_sql;
    exception when others then v_obtenu := sqlstate;
    end;
    if v_obtenu <> p_attendu then
        raise exception '% : attendu %, obtenu %.', p_etape, p_attendu, v_obtenu;
    end if;
end;
$$;
create function pg_temp.verifier(p_etape text, p_vrai boolean) returns void language plpgsql as $$
begin
    if p_vrai is not true then raise exception '% : verification fausse.', p_etape; end if;
end;
$$;

set local role authenticated;
do $$
declare
    e constant text := '''d3810000-0000-4000-8000-000000000001''';
    p26 constant text := '''[{"nom":"T1","date_debut":"2026-09-14","date_fin":"2026-12-18"},{"nom":"T2","date_debut":"2027-01-04","date_fin":"2027-03-26"}]''';
    p27 constant text := '''[{"nom":"T1","date_debut":"2027-09-13","date_fin":"2027-12-17"},{"nom":"T2","date_debut":"2028-01-03","date_fin":"2028-03-24"}]''';
    dest text;
    v_annee uuid;
    v_nouvelle_6 uuid;
    v_nouvelle_5 uuid;
begin
    -- 1 : ouverture, reservee a l'admin, dates controlees, classes rattachees.
    perform pg_temp.attendre('1 prof', 2, format('select public.ouvrir_annee_scolaire(%s, ''2026-2027'', %s)', e, p26), 'PT403');
    perform pg_temp.attendre('1 autre', 6, format('select public.ouvrir_annee_scolaire(%s, ''2026-2027'', %s)', e, p26), 'PT403');
    perform pg_temp.attendre('1 libelle', 1, format('select public.ouvrir_annee_scolaire(%s, ''2026-2028'', %s)', e, p26), 'PT422');
    perform pg_temp.attendre('1 dates', 1, format('select public.ouvrir_annee_scolaire(%s, ''2026-2027'', %s)', e, p27), 'PT422');
    perform pg_temp.attendre('1 chevauche', 1, format('select public.ouvrir_annee_scolaire(%s, ''2026-2027'', %s)', e, replace(p26, '2027-01-04', '2026-12-01')), 'PT422');
    perform pg_temp.attendre('1 ouvrir', 1, format('select public.ouvrir_annee_scolaire(%s, ''2026-2027'', %s)', e, p26), 'ok');
    perform pg_temp.attendre('1 deux fois', 1, format('select public.ouvrir_annee_scolaire(%s, ''2027-2028'', %s)', e, p27), 'PT409');
    perform pg_temp.verifier('1 rattachees', (select count(*) = 2 from public.classe c
        where c.etablissement_id = 'd3810000-0000-4000-8000-000000000001' and c.annee_scolaire = '2026-2027' and c.annee_id is not null));
    perform pg_temp.verifier('1 periodes', (select count(*) = 2 from public.trimestre t
        where t.classe_id = 'd3820000-0000-4000-8000-000000000001'));

    -- 2 : nouvelle classe rattachee d'office ; dates repercutees ; annee protegee.
    perform pg_temp.attendre('2 classe', 1, format('insert into public.classe (etablissement_id, nom, niveau, annee_scolaire, annee_close) values (%s, ''4e A'', ''4e'', ''1999'', true)', e), 'ok');
    perform pg_temp.verifier('2 rattachee', (select c.annee_scolaire = '2026-2027' and not c.annee_close
        and (select count(*) = 2 from public.trimestre t where t.classe_id = c.id)
        from public.classe c where c.nom = '4e A' and c.etablissement_id = 'd3810000-0000-4000-8000-000000000001'));
    perform pg_temp.attendre('2 forcer', 1, 'update public.classe set annee_close = true, annee_id = null where nom = ''4e A''', 'ok');
    perform pg_temp.verifier('2 protegee', (select c.annee_id is not null and not c.annee_close from public.classe c
        where c.nom = '4e A' and c.etablissement_id = 'd3810000-0000-4000-8000-000000000001'));
    select a.id into v_annee from public.lister_annees_scolaires('d3810000-0000-4000-8000-000000000001') a;
    perform pg_temp.attendre('2 dates', 1, format('select public.modifier_periodes_annee(%L, %s)', v_annee, replace(p26, '2026-12-18', '2026-12-11')), 'ok');
    perform pg_temp.attendre('2 dates prof', 2, format('select public.modifier_periodes_annee(%L, %s)', v_annee, p26), 'PT403');
    perform pg_temp.compte(1);
    perform pg_temp.verifier('2 repercutees', (select count(*) = 3 from public.trimestre t join public.classe c on c.id = t.classe_id
        where c.etablissement_id = 'd3810000-0000-4000-8000-000000000001' and t.date_fin = '2026-12-11'));
    perform pg_temp.attendre('2 tables', 1, 'select 1 from public.annee_scolaire', '42501');

    -- 3 : passage. Q quitte l'ecole, il n'est plus dans la liste.
    perform pg_temp.attendre('3 code', 1, 'select public.renouveler_code_classe(''d3820000-0000-4000-8000-000000000001'')', 'ok');
    dest := '''[{"inscription_id":"d3850000-0000-4000-8000-000000000003","classe_id":"d3820000-0000-4000-8000-000000000002"},'
         || '{"inscription_id":"d3850000-0000-4000-8000-000000000004","classe_id":"d3820000-0000-4000-8000-000000000001"},'
         || '{"inscription_id":"d3850000-0000-4000-8000-000000000005","classe_id":null}]''';
    perform pg_temp.attendre('3 effectif', 1, format('select * from public.passer_annee_scolaire(%s, ''2027-2028'', %s, %s)', e, p27, dest), 'PT409');
    perform pg_temp.attendre('3 quitter', 7, 'select public.quitter_liaison_scolaire(''d3840000-0000-4000-8000-000000000007'')', 'ok');
    perform pg_temp.attendre('3 prof', 2, format('select * from public.passer_annee_scolaire(%s, ''2027-2028'', %s, %s)', e, p27, dest), 'PT403');
    perform pg_temp.attendre('3 autre ecole', 1, format('select * from public.passer_annee_scolaire(%s, ''2027-2028'', %s, %s)', e, p27,
        replace(dest, 'd3820000-0000-4000-8000-000000000002', 'd3820000-0000-4000-8000-000000000009')), 'PT422');
    perform pg_temp.attendre('3 meme annee', 1, format('select * from public.passer_annee_scolaire(%s, ''2026-2027'', %s, %s)', e, p26, dest), 'PT409');
    perform pg_temp.attendre('3 passage', 1, format('select * from public.passer_annee_scolaire(%s, ''2027-2028'', %s, %s)', e, p27, dest), 'ok');

    -- 4 : classes reconduites avec matieres, professeur principal et periodes.
    select c.id into v_nouvelle_6 from public.classe c where c.nom = '6e A' and c.annee_scolaire = '2027-2028' and not c.annee_close;
    select c.id into v_nouvelle_5 from public.classe c where c.nom = '5e A' and c.annee_scolaire = '2027-2028' and not c.annee_close;
    perform pg_temp.verifier('4 classes', (select count(*) = 3 from public.lister_classes_scolaires_gerees() c where not c.annee_close)
        and (select count(*) = 3 from public.lister_classes_scolaires_gerees() c where c.annee_close));
    perform pg_temp.verifier('4 matieres', (select m.coefficient = 3 from public.maquette_pedagogique m where m.classe_id = v_nouvelle_6));
    perform pg_temp.verifier('4 principal', (select l.est_principal from public.lister_professeurs_classe(v_nouvelle_6) l));
    perform pg_temp.verifier('4 prof de la matiere', (select l.professeur_id = 'd3830000-0000-4000-8000-000000000002' from public.lister_professeurs_matieres(v_nouvelle_6) l));
    perform pg_temp.verifier('4 periodes', (select count(*) = 2 from public.trimestre t where t.classe_id = v_nouvelle_6 and t.date_debut >= '2027-09-13'));
    perform pg_temp.verifier('4 S en 5e', (select array_agg(l.inscription_id is not null and l.email = 't38-3@test.local') = '{t}' from public.lister_eleves_classe_scolaire(v_nouvelle_5) l));
    perform pg_temp.verifier('4 R en 6e', (select array_agg(l.email) = '{t38-4@test.local}' from public.lister_eleves_classe_scolaire(v_nouvelle_6) l));
    perform pg_temp.verifier('4 code ferme', (select l.code is null from public.lire_code_classe('d3820000-0000-4000-8000-000000000001') l));

    -- 5 : annee close lisible (admin, professeur, eleve) mais figee.
    perform pg_temp.verifier('5 eleves', (select count(*) = 3 from public.lister_eleves_classe_scolaire('d3820000-0000-4000-8000-000000000001')));
    perform pg_temp.compte(2);
    perform pg_temp.verifier('5 note prof', (select count(*) = 1 from public.note where id = 'd3860000-0000-4000-8000-000000000003'));
    update public.note set valeur = 20 where id = 'd3860000-0000-4000-8000-000000000003';
    delete from public.note where id = 'd3860000-0000-4000-8000-000000000003';
    perform pg_temp.verifier('5 note figee', (select valeur = 12 from public.note where id = 'd3860000-0000-4000-8000-000000000003'));
    perform pg_temp.compte(3);
    perform pg_temp.verifier('5 periodes eleve', (select count(*) = 2 from public.trimestre t where t.classe_id = 'd3820000-0000-4000-8000-000000000001'));
    perform pg_temp.attendre('5 matiere', 1, 'update public.maquette_pedagogique set coefficient = 9 where classe_id = ''d3820000-0000-4000-8000-000000000001''', 'PT409');
    perform pg_temp.attendre('5 periode', 1, 'delete from public.trimestre where classe_id = ''d3820000-0000-4000-8000-000000000001''', 'PT409');
    perform pg_temp.attendre('5 code', 1, 'select public.renouveler_code_classe(''d3820000-0000-4000-8000-000000000001'')', 'PT409');
    perform pg_temp.attendre('5 renommer', 1, 'update public.classe set nom = ''X'' where id = ''d3820000-0000-4000-8000-000000000001''', 'PT409');
    perform pg_temp.attendre('5 dates', 1, format('select public.modifier_periodes_annee(%L, %s)', v_annee, p26), 'PT409');

    -- 6 : quitter l'ecole coupe aussi l'historique ; la suppression de compte marche.
    perform pg_temp.attendre('6 quitter', 3, 'select public.quitter_liaison_scolaire(''d3840000-0000-4000-8000-000000000003'')', 'ok');
    perform pg_temp.compte(2);
    perform pg_temp.verifier('6 coupe', not exists (select 1 from public.note where id = 'd3860000-0000-4000-8000-000000000003'));
    perform pg_temp.attendre('6 supprimer', 4, 'select public.supprimer_mon_compte(''SUPPRIMER'')', 'ok');
end;
$$;
reset role;

do $$
begin
    if has_function_privilege('anon', 'public.passer_annee_scolaire(uuid, text, jsonb, jsonb)', 'execute')
       or has_function_privilege('authenticated', 'public.creer_annee_scolaire(uuid, text)', 'execute')
       or has_function_privilege('authenticated', 'public.ecrire_periodes_annee(uuid, jsonb)', 'execute') then
        raise exception '7 : droits trop larges.';
    end if;
end;
$$;

rollback;
