-- Regression 0039 : liste d'eleves d'une classe.
-- A executer apres 0039 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 admin, 2 professeur non principal, 3 Awa, 4 et 5 homonymes, 6 autre admin.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d3900000-0000-4000-8000-00000000000' || n)::uuid, 't39-' || n || '@test.local', now(), '{}'
  from generate_series(1, 6) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d3900000-0000-4000-8000-000000000001', 'd3900000-0000-4000-8000-000000000006');
update public.utilisateur set role = 'professeur' where id = 'd3900000-0000-4000-8000-000000000002';
update public.utilisateur set nom = 'Dossou-Yovo', prenom = 'Awa' where id = 'd3900000-0000-4000-8000-000000000003';
update public.utilisateur set nom = 'Test', prenom = 'Koffi'
 where id in ('d3900000-0000-4000-8000-000000000004', 'd3900000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d3910000-0000-4000-8000-000000000001', 'Ecole T39', 'Ville', 'ceg', 'd3900000-0000-4000-8000-000000000001'),
    ('d3910000-0000-4000-8000-000000000002', 'Autre T39', 'Ville', 'ceg', 'd3900000-0000-4000-8000-000000000006');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id) values
    ('d3910000-0000-4000-8000-000000000001', 'd3900000-0000-4000-8000-000000000001', 'd3900000-0000-4000-8000-000000000001'),
    ('d3910000-0000-4000-8000-000000000002', 'd3900000-0000-4000-8000-000000000006', 'd3900000-0000-4000-8000-000000000006');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d3920000-0000-4000-8000-000000000001', 'd3910000-0000-4000-8000-000000000001', '6e A', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d3930000-0000-4000-8000-000000000002', 'd3900000-0000-4000-8000-000000000002', 'd3910000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id) values
    ('d3930000-0000-4000-8000-000000000002', 'd3920000-0000-4000-8000-000000000001', 'd3910000-0000-4000-8000-000000000001');

create function pg_temp.attendre(p_etape text, p_compte integer, p_sql text, p_attendu text)
returns void language plpgsql as $$
declare v_obtenu text := 'ok';
begin
    perform set_config('request.jwt.claims', format(
        '{"sub":"d3900000-0000-4000-8000-%s","role":"authenticated"}', lpad(p_compte::text, 12, '0')), true);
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
    c constant uuid := 'd3920000-0000-4000-8000-000000000001';
    liste constant text := '''[{"nom":"DOSSOU YOVO","prenom":"Awa","date_naissance":"2014-03-02"},{"nom":"TEST","prenom":"Koffi","date_naissance":null},{"nom":"Libre","prenom":"Sena","date_naissance":null}]''';
    v_code text;
    v_demande uuid;
    v_ligne uuid;
    v_autre uuid;
    r record;
    n integer;
begin
    -- 1 : import reserve, controle, sans doublon.
    perform pg_temp.attendre('1 prof', 2, format('select * from public.importer_liste_classe(%L, %s)', c, liste), 'PT403');
    perform pg_temp.attendre('1 autre', 6, format('select * from public.importer_liste_classe(%L, %s)', c, liste), 'PT403');
    perform pg_temp.attendre('1 vide', 1, format('select * from public.importer_liste_classe(%L, ''[]'')', c), 'PT422');
    perform pg_temp.attendre('1 futur', 1, format('select * from public.importer_liste_classe(%L, ''[{"nom":"A","prenom":"B","date_naissance":"2999-01-01"}]'')', c), 'PT422');
    perform pg_temp.attendre('1 import', 1, format('select * from public.importer_liste_classe(%L, %s)', c, liste), 'ok');
    select * into r from public.importer_liste_classe(c, '[{"nom":"awa","prenom":"Dossou-Yovo"},{"nom":"Test","prenom":"Sena"}]');
    perform pg_temp.verifier('1 doublon', r.ajoutes = 1 and r.doublons = 1);

    -- 2 : lecture : naissance cachee au professeur, rien pour un eleve ou une autre ecole.
    perform pg_temp.verifier('2 admin', (select count(*) = 1 from public.lister_liste_classe(c) l where l.date_naissance is not null));
    perform pg_temp.attendre('2 eleve', 3, format('select * from public.lister_liste_classe(%L)', c), 'PT403');
    perform pg_temp.attendre('2 autre', 6, format('select * from public.lister_liste_classe(%L)', c), 'PT403');
    perform pg_temp.attendre('2 prof', 2, format('select * from public.lister_liste_classe(%L)', c), 'ok');
    perform pg_temp.verifier('2 naissance', (select count(*) = 4 and count(l.date_naissance) = 0 from public.lister_liste_classe(c) l));
    perform pg_temp.attendre('2 table', 1, 'select 1 from public.liste_eleve', '42501');

    -- 3 : Awa entre par le code et retrouve sa ligne.
    perform pg_temp.attendre('3 code', 1, format('select public.renouveler_code_classe(%L)', c), 'ok');
    select l.code into v_code from public.lire_code_classe(c) l;
    for n in 3..5 loop
        perform pg_temp.attendre('3 demande', n, format('select public.demander_entree_classe(%L)', v_code), 'ok');
    end loop;
    perform pg_temp.attendre('3 liste', 1, 'select 1', 'ok');
    select d.id into v_demande from public.lister_demandes_classe(c) d
      join public.lister_demandes_liste(c) s on s.demande_id = d.id and s.sur_liste
     where d.email = 't39-3@test.local';
    perform public.traiter_demande_classe(v_demande, true);
    perform pg_temp.verifier('3 rattachee', (select l.statut = 'inscrit' from public.lister_liste_classe(c) l where l.prenom = 'Awa'));

    -- 4 : premier Koffi rattache d'office, le second jamais a la meme ligne.
    for v_demande in select d.id from public.lister_demandes_classe(c) d order by d.email loop
        perform public.traiter_demande_classe(v_demande, true);
    end loop;
    perform pg_temp.verifier('4 un seul', (select count(*) = 2 from public.lister_liste_classe(c) l where l.statut = 'inscrit'));
    perform pg_temp.verifier('4 le premier', (select e.email = 't39-4@test.local'
        from public.lister_liste_classe(c) l
        join public.lister_eleves_classe_scolaire(c) e on e.inscription_id = l.inscription_id
       where l.prenom = 'Koffi'));

    -- 5 : rattachement a la main.
    select e.inscription_id into v_autre from public.lister_eleves_classe_scolaire(c) e
     where not exists (select 1 from public.lister_liste_classe(c) l where l.inscription_id = e.inscription_id);
    select l.id into v_ligne from public.lister_liste_classe(c) l where l.nom = 'Libre';
    perform pg_temp.attendre('5 prof', 2, format('select public.rattacher_ligne_liste(%L, %L)', v_ligne, v_autre), 'PT403');
    perform pg_temp.attendre('5 hors classe', 1, format('select public.rattacher_ligne_liste(%L, gen_random_uuid())', v_ligne), 'PT422');
    perform pg_temp.attendre('5 main', 1, format('select public.rattacher_ligne_liste(%L, %L)', v_ligne, v_autre), 'ok');
    perform pg_temp.attendre('5 deux fois', 1, format('select public.rattacher_ligne_liste((select l.id from public.lister_liste_classe(%L) l where l.prenom = ''Sena'' and l.nom = ''Test''), %L)', c, v_autre), 'PT409');
    perform pg_temp.attendre('5 detacher', 1, format('select public.rattacher_ligne_liste(%L, null)', v_ligne), 'ok');
    perform pg_temp.attendre('5 supprimer prof', 2, format('select public.supprimer_ligne_liste(%L)', v_ligne), 'PT403');
    perform pg_temp.attendre('5 supprimer', 1, format('select public.supprimer_ligne_liste(%L)', v_ligne), 'ok');

    -- 6 : passage d'annee : la ligne d'Awa la suit, la liste close est figee.
    perform pg_temp.attendre('6 ouvrir', 1, 'select public.ouvrir_annee_scolaire(''d3910000-0000-4000-8000-000000000001'', ''2026-2027'', ''[{"nom":"S1","date_debut":"2026-09-14","date_fin":"2027-01-30"},{"nom":"S2","date_debut":"2027-02-01","date_fin":"2027-06-30"}]'')', 'ok');
    perform 1 from public.passer_annee_scolaire('d3910000-0000-4000-8000-000000000001', '2027-2028',
        '[{"nom":"S1","date_debut":"2027-09-14","date_fin":"2028-01-30"},{"nom":"S2","date_debut":"2028-02-01","date_fin":"2028-06-30"}]',
        (select jsonb_agg(jsonb_build_object('inscription_id', e.inscription_id, 'classe_id', c))
           from public.lister_eleves_passage('d3910000-0000-4000-8000-000000000001') e));
    perform pg_temp.verifier('6 suivie', (select l.statut = 'inscrit' and l.date_naissance = '2014-03-02'
        from public.classe k, public.lister_liste_classe(k.id) l
       where k.etablissement_id = 'd3910000-0000-4000-8000-000000000001' and not k.annee_close and l.prenom = 'Awa'));
    perform pg_temp.attendre('6 figee', 1, format('select * from public.importer_liste_classe(%L, %s)', c, liste), 'PT409');
    perform pg_temp.attendre('6 suppression', 3, 'select public.supprimer_mon_compte(''SUPPRIMER'')', 'ok');
end;
$$;
reset role;

do $$
begin
    if exists (select 1 from public.liste_eleve s where s.prenom = 'Awa' and s.inscription_id is not null)
       or has_function_privilege('anon', 'public.importer_liste_classe(uuid, jsonb)', 'execute')
       or has_function_privilege('authenticated', 'public.rattacher_liste_auto(uuid)', 'execute') then
        raise exception '7 : rattachement ou droits incorrects.';
    end if;
end;
$$;

rollback;
