-- 0053 : logo, photo, matricule et groupes. Données fictives, rien n'est conservé.
begin;

-- 1 directeur, 2 surveillant, 3 prof principal, 4 prof simple, 5 et 6 élèves, 7 parent de 5, 8 élève d'ailleurs.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d5300000-0000-4000-8000-00000000000' || n)::uuid, 't53-' || n || '@test.local', now(),
       jsonb_build_object('nom', 'NOM' || n, 'prenom', 'Prenom' || n)
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d5300000-0000-4000-8000-000000000001', 'd5300000-0000-4000-8000-000000000002');
update public.utilisateur set role = 'professeur'
 where id in ('d5300000-0000-4000-8000-000000000003', 'd5300000-0000-4000-8000-000000000004');
update public.utilisateur set role = 'parent' where id = 'd5300000-0000-4000-8000-000000000007';
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d5310000-0000-4000-8000-000000000001', 'Ecole T53', 'Ville', 'college_prive', 'd5300000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d5310000-0000-4000-8000-000000000001', 'd5300000-0000-4000-8000-000000000002', 'd5300000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d5320000-0000-4000-8000-000000000001', 'd5310000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d5320000-0000-4000-8000-000000000002', 'd5310000-0000-4000-8000-000000000001', '5e A', '5e');
insert into public.professeur (id, utilisateur_id, etablissement_id)
select ('d5330000-0000-4000-8000-00000000000' || n)::uuid, ('d5300000-0000-4000-8000-00000000000' || n)::uuid,
       'd5310000-0000-4000-8000-000000000001' from generate_series(3, 4) n;
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd5320000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd5330000-0000-4000-8000-000000000003'
  from public.professeur p where p.etablissement_id = 'd5310000-0000-4000-8000-000000000001';
create function pg_temp.matiere(p_code text) returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = p_code and m.eleve_id is null limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd5310000-0000-4000-8000-000000000001', 'd5320000-0000-4000-8000-000000000001', pg_temp.matiere(x.c), x.k
  from (values ('MAT', 4), ('SVT', 2), ('FRA', 3), ('EPS', 1)) x (c, k);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin) values
    ('d5350000-0000-4000-8000-000000000001', 'd5320000-0000-4000-8000-000000000001', 'T1', current_date - 80, current_date - 1);
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d5360000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd5310000-0000-4000-8000-000000000001', 'actif'
  from generate_series(5, 6) n join public.eleve e on e.utilisateur_id = ('d5300000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d5370000-0000-4000-8000-00000000000' || n)::uuid, ('d5360000-0000-4000-8000-00000000000' || n)::uuid,
       'd5320000-0000-4000-8000-000000000001', 'd5310000-0000-4000-8000-000000000001', 'actif' from generate_series(5, 6) n;
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd5300000-0000-4000-8000-000000000007', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd5300000-0000-4000-8000-000000000005';
-- Élève 5 : maths 16, SVT 10, français 12, EPS 18. Trois évaluations égales par matière.
insert into public.evaluation (id, classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, publiee_le)
select gen_random_uuid(), 'd5320000-0000-4000-8000-000000000001', pg_temp.matiere(c), 'd5350000-0000-4000-8000-000000000001', t, c, current_date - 10, now()
  from unnest(array['MAT', 'SVT', 'FRA', 'EPS']) c, unnest(array['interrogation', 'devoir', 'composition']) t;
insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
select v.id, i.id, 'note', case when i.id = 'd5370000-0000-4000-8000-000000000006' then 11
       else (jsonb_build_object('MAT', 16, 'SVT', 10, 'FRA', 12, 'EPS', 18)->>v.titre)::numeric end
  from public.evaluation v join public.inscription_eleve_classe i on i.classe_id = v.classe_id
 where v.classe_id = 'd5320000-0000-4000-8000-000000000001';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d5300000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;
create function pg_temp.refus(p_cas text, p_sql text, p_detail text) returns void language plpgsql as $$
declare v_detail text;
begin
    begin
        execute p_sql;
    exception when others then
        get stacked diagnostics v_detail = pg_exception_detail;
        if v_detail is distinct from p_detail then
            raise exception '% : refus inattendu % (%)', p_cas, sqlerrm, v_detail;
        end if;
        return;
    end;
    raise exception '% : accepte', p_cas;
end;
$$;

-- L'identifiant est lu ici : sous le compte 8, la RLS le cacherait et le test passerait null.
select set_config('t53.eleve5', (select e.id::text from public.eleve e
                                  where e.utilisateur_id = 'd5300000-0000-4000-8000-000000000005'), true);

set local role authenticated;
do $$
declare
    cl constant uuid := 'd5320000-0000-4000-8000-000000000001';
    ec constant uuid := 'd5310000-0000-4000-8000-000000000001';
    i5 constant uuid := 'd5370000-0000-4000-8000-000000000005';
    i6 constant uuid := 'd5370000-0000-4000-8000-000000000006';
    t1 constant uuid := 'd5350000-0000-4000-8000-000000000001';
    img constant text := 'data:image/jpeg;base64,/9j/AAAA';
    r jsonb; e jsonb; n integer; v record;
begin
    -- 1 : qui écrit quoi.
    foreach n in array array[4, 5, 7, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 photo ' || n, format('select public.enregistrer_photo(%L, %L)', i5, img), 'liste_reservee');
        perform pg_temp.refus('1 matricule ' || n, format('select public.enregistrer_matricule(%L, ''A1'')', i5), 'liste_reservee');
    end loop;
    foreach n in array array[2, 3, 4, 5] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 logo ' || n, format('select public.enregistrer_logo(%L, %L)', ec, img), 'logo_reserve');
    end loop;
    foreach n in array array[5, 7, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 fiches ' || n, format('select public.lire_fiches_classe(%L)', cl), 'classe_non_geree');
    end loop;

    -- 2 : images refusées : SVG, adresse, trop lourde.
    perform pg_temp.compte(1);
    perform pg_temp.refus('2 svg', format('select public.enregistrer_logo(%L, ''data:image/svg+xml;base64,AAAA'')', ec), 'image_invalide');
    perform pg_temp.refus('2 adresse', format('select public.enregistrer_logo(%L, ''https://exemple.test/a.png'')', ec), 'image_invalide');
    perform pg_temp.refus('2 lourde', format('select public.enregistrer_photo(%L, ''data:image/png;base64,'' || repeat(''A'', 60000))', i5), 'image_invalide');
    perform public.enregistrer_logo(ec, img);
    perform pg_temp.compte(2);
    if public.lire_logo(ec)->>'image' <> img then raise exception '2 logo'; end if;
    foreach n in array array[4, 5, 7, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('2 lire logo ' || n, format('select public.lire_logo(%L)', ec), 'logo_reserve');
    end loop;

    -- 3 : le professeur principal remplit la fiche ; le matricule est unique dans la classe.
    perform pg_temp.compte(3);
    perform public.enregistrer_photo(i5, img);
    perform public.enregistrer_matricule(i5, ' M-005 ');
    perform pg_temp.refus('3 doublon', format('select public.enregistrer_matricule(%L, ''m-005'')', i6), 'matricule_deja_pris');
    perform pg_temp.refus('3 long', format('select public.enregistrer_matricule(%L, repeat(''9'', 31))', i6), 'matricule_invalide');
    perform pg_temp.compte(4);
    r := public.lire_fiches_classe(cl);
    if r->>'logo' <> img or (r->>'peut_gerer')::boolean or r->'eleves'->0->>'matricule' <> 'M-005'
       or r->'eleves'->0->>'photo' <> img or r->'eleves'->1->>'photo' is not null then raise exception '3 : %', r; end if;

    -- 4 : l'import complète une ligne existante, sans la doubler ; un même nom avec un autre matricule est un homonyme.
    perform pg_temp.compte(3);
    select * into v from public.importer_liste_classe(cl, '[{"nom":"NOM6","prenom":"Prenom6"},{"nom":"PAUL","prenom":"Ama"}]');
    if (v.ajoutes, v.doublons, v.rattaches) <> (2, 0, 1) then raise exception '4 a : %', v; end if;
    select * into v from public.importer_liste_classe(cl,
        '[{"nom":"NOM6","prenom":"Prenom6","matricule":"M-006"},{"nom":"PAUL","prenom":"Ama","matricule":"M-1"},
          {"nom":"PAUL","prenom":"Ama","matricule":"M-2"},{"nom":"AUTRE","prenom":"Nom","matricule":"m-1"}]');
    if (v.ajoutes, v.doublons) <> (1, 3) then raise exception '4 b : %', v; end if;

    -- 5 : bulletin : matricule, groupes dans l'ordre, moyennes pondérées.
    r := public.lire_bulletins(cl, t1);
    select x->'contenu' into e from jsonb_array_elements(r->'eleves') x where x->>'inscription_id' = i5::text;
    if e->'eleve'->>'matricule' <> 'M-005' then raise exception '5 matricule : %', e->'eleve'; end if;
    if jsonb_path_query_array(e, '$.groupes[*].groupe') <> '["litteraires", "scientifiques", "autres"]'
       or round((e->'groupes'->0->>'moyenne')::numeric, 2) <> 12
       or round((e->'groupes'->1->>'moyenne')::numeric, 2) <> 14
       or round((e->'groupes'->2->>'moyenne')::numeric, 2) <> 18
       or round((e->>'moyenne')::numeric, 2) <> 13.8 then raise exception '5 groupes : % / %', e->'groupes', e->'moyenne'; end if;
    if e->'matieres'->0->>'groupe' <> 'litteraires' or e->'matieres'->3->>'groupe' <> 'autres' then raise exception '5 ordre : %', e->'matieres'; end if;
    if (select x->'contenu'->'eleve'->>'matricule' from jsonb_array_elements(r->'eleves') x where x->>'inscription_id' = i6::text) <> 'M-006' then raise exception '5 importe'; end if;

    -- 6 : les familles ne voient les images qu'une fois le bulletin publié ; un inconnu, jamais.
    perform pg_temp.compte(7);
    if public.images_mes_bulletins((select p.eleve_id from public.parent p where p.utilisateur_id = 'd5300000-0000-4000-8000-000000000007'))->'photos' <> '{}' then raise exception '6 avant publication'; end if;
    perform pg_temp.compte(1);
    perform public.cloturer_periode(t1);
    perform public.publier_bulletins(t1, true);
    foreach n in array array[5, 7] loop
        perform pg_temp.compte(n);
        r := public.images_mes_bulletins(case when n = 7 then (select p.eleve_id from public.parent p where p.utilisateur_id = 'd5300000-0000-4000-8000-000000000007') end);
        if r->'photos'->>ec::text <> img or r->'logos'->>ec::text <> img
           or (select count(*) from jsonb_object_keys(r->'bulletins')) <> 1 then raise exception '6 compte % : %', n, r; end if;
    end loop;
    perform pg_temp.compte(8);
    if public.images_mes_bulletins(null) <> '{"logos": {}, "photos": {}, "bulletins": {}}' then raise exception '6 autre eleve'; end if;
    perform pg_temp.refus('6 autre parent', format('select public.images_mes_bulletins(%L)',
        current_setting('t53.eleve5')), 'parent_link_required');

    -- 7 : retirer la photo.
    perform pg_temp.compte(3);
    perform public.enregistrer_photo(i5, null);
    if public.lire_fiches_classe(cl)->'eleves'->0->>'photo' is not null then raise exception '7'; end if;
    perform public.enregistrer_photo(i5, img);
end;
$$;
reset role;

-- 8 : le matricule suit l'élève l'année suivante ; la photo part avec sa liaison ; aucune porte directe.
insert into public.liste_eleve (classe_id, nom, prenom, matricule) values
    ('d5320000-0000-4000-8000-000000000002', 'DEJA', 'Pris', 'm-005');
update public.classe set annee_close = true where id = 'd5320000-0000-4000-8000-000000000001';
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut) values
    ('d5380000-0000-4000-8000-000000000006', 'd5360000-0000-4000-8000-000000000006', 'd5320000-0000-4000-8000-000000000002', 'd5310000-0000-4000-8000-000000000001', 'actif'),
    ('d5380000-0000-4000-8000-000000000005', 'd5360000-0000-4000-8000-000000000005', 'd5320000-0000-4000-8000-000000000002', 'd5310000-0000-4000-8000-000000000001', 'actif');
do $$
begin
    if (select s.matricule from public.liste_eleve s where s.inscription_id = 'd5380000-0000-4000-8000-000000000006') is distinct from 'M-006' then raise exception '8 passage'; end if;
    -- Matricule déjà pris dans la nouvelle classe : l'élève passe quand même, sans matricule.
    if not exists (select 1 from public.liste_eleve s where s.inscription_id = 'd5380000-0000-4000-8000-000000000005' and s.matricule is null) then raise exception '8 matricule pris'; end if;
    if (select confdeltype from pg_constraint where conname = 'photo_eleve_liaison_id_fkey') <> 'c' then raise exception '8 cascade'; end if;
    if has_table_privilege('authenticated', 'public.photo_eleve', 'select') or has_table_privilege('authenticated', 'public.logo_etablissement', 'select')
       or has_function_privilege('anon', 'public.lire_fiches_classe(uuid)', 'execute')
       or has_function_privilege('authenticated', 'public.contenu_bulletins(uuid)', 'execute') then raise exception '8 droits'; end if;
end;
$$;
rollback;
