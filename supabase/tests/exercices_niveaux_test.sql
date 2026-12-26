-- Regression 0063 : le meme exercice en trois niveaux.
-- A executer apres 0063 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d6300000-0000-4000-8000-00000000000' || n)::uuid, 't63-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d6300000-0000-4000-8000-000000000001', 'd6300000-0000-4000-8000-000000000002', 'd6300000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d6300000-0000-4000-8000-000000000004', 'd6300000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d6310000-0000-4000-8000-000000000001', 'Ecole T63', 'Ville', 'ceg', 'd6300000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d6310000-0000-4000-8000-000000000001', 'd6300000-0000-4000-8000-000000000002', 'd6300000-0000-4000-8000-000000000001', 'censeur'),
    ('d6310000-0000-4000-8000-000000000001', 'd6300000-0000-4000-8000-000000000003', 'd6300000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d6320000-0000-4000-8000-000000000001', 'd6310000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d6320000-0000-4000-8000-000000000002', 'd6310000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d6330000-0000-4000-8000-000000000004', 'd6300000-0000-4000-8000-000000000004', 'd6310000-0000-4000-8000-000000000001'),
    ('d6330000-0000-4000-8000-000000000005', 'd6300000-0000-4000-8000-000000000005', 'd6310000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd6320000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd6330000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd6310000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d6340000-0000-4000-8000-000000000001', 'A Maths T63', 'T63M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd6310000-0000-4000-8000-000000000001', 'd6320000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd6340000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd6320000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd6340000-0000-4000-8000-000000000001'::uuid, 'd6330000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd6330000-0000-4000-8000-000000000005') x (m, p);
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d6360000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd6310000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d6300000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d6370000-0000-4000-8000-00000000000' || n)::uuid, ('d6360000-0000-4000-8000-00000000000' || n)::uuid,
       'd6320000-0000-4000-8000-000000000001', 'd6310000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd6300000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd6300000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd6300000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d6300000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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

-- Une deuxieme classe, avec l'eleve 7.
update public.inscription_eleve_classe set classe_id = 'd6320000-0000-4000-8000-000000000002'
 where id = 'd6370000-0000-4000-8000-000000000007';

create function pg_temp.niveaux(p_corrige text default 'On ajoute.') returns jsonb language sql as $$
    select jsonb_object_agg(n, jsonb_build_object('enonce', 'Situation ' || n, 'questions', jsonb_build_array(
        jsonb_build_object('enonce', '1 + 1 ?', 'indices', jsonb_build_array('Comptez.'), 'corrige', p_corrige, 'reponse', '2'))))
      from unnest(array['bases', 'consolider', 'approfondir']) n;
$$;

set local role authenticated;
do $$
declare
    creer constant text := 'select public.enregistrer_exercice_classe(null, ''d6320000-0000-4000-8000-000000000001'', ''d6340000-0000-4000-8000-000000000001'', %L, %L)';
    v uuid; r jsonb; n integer;
begin
    -- 1 : seul le professeur de la matiere ecrit.
    foreach n in array array[1, 3, 5, 6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 compte ' || n, format(creer, 'E', pg_temp.niveaux()), 'cahier_non_autorise');
    end loop;
    perform pg_temp.compte(4);
    perform pg_temp.refus('1 titre', format(creer, ' ', pg_temp.niveaux()), 'exercice_invalide');
    perform pg_temp.refus('1 deux niveaux', format(creer, 'E', pg_temp.niveaux() - 'bases'), 'exercice_invalide');
    perform pg_temp.refus('1 corrige vide', format(creer, 'E', pg_temp.niveaux(' ')), 'exercice_invalide');
    perform pg_temp.refus('1 sans question', format(creer, 'E', jsonb_set(pg_temp.niveaux(), '{bases,questions}', '[]')), 'exercice_invalide');
    perform pg_temp.refus('1 sans indices', format(creer, 'E', pg_temp.niveaux() #- '{bases,questions,0,indices}'), 'exercice_invalide');
    perform pg_temp.refus('1 liste', format(creer, 'E', '[]'), 'exercice_invalide');
    execute format(creer, 'Additions', pg_temp.niveaux()) into v;
    if public.enregistrer_exercice_classe(v, 'd6320000-0000-4000-8000-000000000001', 'd6340000-0000-4000-8000-000000000001',
        'Les additions', pg_temp.niveaux()) <> v then raise exception '1 modifier'; end if;

    -- 2 : un brouillon reste chez le personnel.
    perform pg_temp.compte(6);
    if public.mes_exercices_classe() <> '[]' then raise exception '2 brouillon'; end if;
    perform pg_temp.refus('2 ouvrir', format('select public.ouvrir_exercice_classe(%L)', v), 'exercice_introuvable');
    perform pg_temp.refus('2 noter', format('select public.noter_exercice_classe(%L, ''bases'', ''reussi'')', v), 'exercice_introuvable');
    perform pg_temp.refus('2 publier', format('select public.publier_exercice_classe(%L)', v), 'cahier_non_autorise');
    perform pg_temp.refus('2 lister', 'select public.lister_exercices_classe(''d6320000-0000-4000-8000-000000000001'')', 'classe_non_geree');
    perform pg_temp.refus('2 lire', format('select public.lire_exercice_classe(%L)', v), 'exercice_introuvable');

    -- 3 : envoye, il ne change plus ; l'eleve de la classe le voit, pas celui d'une autre classe.
    perform pg_temp.compte(4);
    perform public.publier_exercice_classe(v);
    perform pg_temp.refus('3 fige', format('select public.enregistrer_exercice_classe(%L, ''d6320000-0000-4000-8000-000000000001'', ''d6340000-0000-4000-8000-000000000001'', ''E'', %L)', v, pg_temp.niveaux()), 'exercice_envoye');
    perform pg_temp.compte(7);
    if public.mes_exercices_classe() <> '[]' then raise exception '3 autre classe'; end if;
    perform pg_temp.refus('3 autre classe', format('select public.ouvrir_exercice_classe(%L)', v), 'exercice_introuvable');
    perform pg_temp.compte(6);
    r := public.ouvrir_exercice_classe(v);
    if r->>'titre' <> 'Les additions' or r->'bilans' <> '{}' or r->'niveaux'->'approfondir'->>'enonce' <> 'Situation approfondir' then raise exception '3 : %', r; end if;

    -- 4 : le bilan se corrige, un par version.
    perform pg_temp.refus('4 niveau', format('select public.noter_exercice_classe(%L, ''expert'', ''reussi'')', v), 'bilan_invalide');
    perform pg_temp.refus('4 bilan', format('select public.noter_exercice_classe(%L, ''bases'', null)', v), 'bilan_invalide');
    perform public.noter_exercice_classe(v, 'bases', 'a_refaire');
    perform public.noter_exercice_classe(v, 'bases', 'reussi');
    perform public.noter_exercice_classe(v, 'consolider', 'a_refaire');
    r := public.mes_exercices_classe();
    if r->0->'bilans' <> '{"bases": "reussi", "consolider": "a_refaire"}' then raise exception '4 : %', r; end if;

    -- 5 : la direction lit, le professeur retire.
    perform pg_temp.compte(3);
    r := public.lister_exercices_classe('d6320000-0000-4000-8000-000000000001');
    if (r->0->>'nb_faits')::integer <> 1 or (r->0->>'nb_eleves')::integer <> 1 or (r->0->>'modifiable')::boolean then raise exception '5 : %', r; end if;
    if public.lire_exercice_classe(v)->'eleves'->0->'bilans'->>'bases' <> 'reussi' then raise exception '5 lire'; end if;
    perform pg_temp.refus('5 retrait', format('select public.supprimer_exercice_classe(%L)', v), 'cahier_non_autorise');
    perform pg_temp.compte(4);
    perform public.supprimer_exercice_classe(v);
    perform pg_temp.compte(6);
    if public.mes_exercices_classe() <> '[]' then raise exception '5 retire'; end if;
end;
$$;
reset role;

do $$
begin
    if exists (select 1 from public.exercice_classe_bilan) and exists (
        select 1 from public.exercice_classe_bilan b join public.eleve e on e.id = b.eleve_id
         where e.utilisateur_id = 'd6300000-0000-4000-8000-000000000006') then
        raise exception '6 : bilans restes apres la suppression.';
    end if;
    if has_table_privilege('authenticated', 'public.exercice_classe', 'select')
       or has_table_privilege('authenticated', 'public.exercice_classe_bilan', 'insert')
       or has_function_privilege('anon', 'public.ouvrir_exercice_classe(uuid)', 'execute')
       or has_function_privilege('authenticated', 'public.niveaux_exercice_valides(jsonb)', 'execute') then
        raise exception '6 : droits incorrects.';
    end if;
end;
$$;

rollback;
