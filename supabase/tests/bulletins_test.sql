-- Regression 0045 : bulletins, conseil de classe, cloture et publication.
-- A executer apres 0045 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4500000-0000-4000-8000-00000000000' || n)::uuid, 't45-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4500000-0000-4000-8000-000000000001', 'd4500000-0000-4000-8000-000000000002', 'd4500000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d4500000-0000-4000-8000-000000000004', 'd4500000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4510000-0000-4000-8000-000000000001', 'Ecole T45', 'Ville', 'ceg', 'd4500000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4510000-0000-4000-8000-000000000001', 'd4500000-0000-4000-8000-000000000002', 'd4500000-0000-4000-8000-000000000001', 'censeur'),
    ('d4510000-0000-4000-8000-000000000001', 'd4500000-0000-4000-8000-000000000003', 'd4500000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4520000-0000-4000-8000-000000000001', 'd4510000-0000-4000-8000-000000000001', '6e A', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4530000-0000-4000-8000-000000000004', 'd4500000-0000-4000-8000-000000000004', 'd4510000-0000-4000-8000-000000000001'),
    ('d4530000-0000-4000-8000-000000000005', 'd4500000-0000-4000-8000-000000000005', 'd4510000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd4520000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd4530000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd4510000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d4540000-0000-4000-8000-000000000001', 'A Maths T45', 'T45M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd4510000-0000-4000-8000-000000000001', 'd4520000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd4540000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd4520000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd4540000-0000-4000-8000-000000000001'::uuid, 'd4530000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd4530000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d4550000-0000-4000-8000-00000000000' || n)::uuid, 'd4520000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4560000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd4510000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d4500000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4570000-0000-4000-8000-00000000000' || n)::uuid, ('d4560000-0000-4000-8000-00000000000' || n)::uuid,
       'd4520000-0000-4000-8000-000000000001', 'd4510000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd4500000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd4500000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd4500000-0000-4000-8000-000000000006';

create function pg_temp.evaluer(p_t integer, p_m uuid, p_type text, p_a numeric, p_b numeric) returns void language plpgsql as $$
declare v uuid;
begin
    insert into public.evaluation (classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, publiee_le)
    values ('d4520000-0000-4000-8000-000000000001', p_m, ('d4550000-0000-4000-8000-00000000000' || p_t)::uuid, p_type, p_type, current_date, now())
    returning id into v;
    insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur) values
        (v, 'd4570000-0000-4000-8000-000000000006', 'note', p_a), (v, 'd4570000-0000-4000-8000-000000000007', 'note', p_b);
end;
$$;
-- Eleve 6 : maths 15, conduite 16 : (15 x 4 + 16) / 5 = 15,2. Eleve 7 : 12 et 10 : 11,6.
-- La composition du T1 manque encore.
select pg_temp.evaluer(t, 'd4540000-0000-4000-8000-000000000001', y, 15, 12)
  from generate_series(1, 3) t, unnest(array['interrogation', 'devoir', 'composition']) y where (t, y) <> (1, 'composition');
select pg_temp.evaluer(t, pg_temp.conduite(), 'devoir', 16, 10) from generate_series(1, 3) t;

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4500000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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

set local role authenticated;
do $$
declare
    k constant uuid := 'd4520000-0000-4000-8000-000000000001';
    maths constant uuid := 'd4540000-0000-4000-8000-000000000001';
    t1 constant uuid := 'd4550000-0000-4000-8000-000000000001';
    t2 constant uuid := 'd4550000-0000-4000-8000-000000000002';
    i6 constant uuid := 'd4570000-0000-4000-8000-000000000006';
    i7 constant uuid := 'd4570000-0000-4000-8000-000000000007';
    j jsonb;
    c jsonb;
    v uuid;
    n integer;
begin
    -- 1 : la conduite est complete avec une seule note ; les maths attendent la composition.
    perform pg_temp.compte(1);
    j := public.moyennes_classe(k, 1);
    if jsonb_array_length(j->'anomalies') <> 1 or j->'anomalies'->0->>'matiere' <> 'A Maths T45' then
        raise exception '1 : %', j->'anomalies';
    end if;
    perform pg_temp.refus('1 cloture', format('select public.cloturer_periode(%L)', t1), 'moyennes_incompletes');

    -- 2 : le professeur de maths termine, puis ecrit ses appreciations ; les autres non.
    perform pg_temp.compte(4);
    v := public.enregistrer_evaluation(k, null, maths, t1, 'composition', null, current_date, 20);
    perform public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"note","valeur":15},{"inscription_id":"%s","statut":"note","valeur":12}]', i6, i7)::jsonb);
    perform public.publier_evaluation(v, true);
    perform public.enregistrer_appreciations(t1, maths, format('[{"inscription_id":"%s","texte":" Tres regulier "}]', i6)::jsonb);
    foreach n in array array[1, 5] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('2', format('select public.enregistrer_appreciations(%L, %L, ''[]'')', t1, maths), 'matiere_non_attribuee');
    end loop;

    -- 3 : conseil : principal et direction, pas les autres.
    foreach n in array array[3, 5] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('3', format('select public.enregistrer_conseil(%L, ''[]'')', t1),
                              case n when 3 then 'classe_non_geree' else 'conseil_reserve' end);
    end loop;
    perform pg_temp.compte(4);
    perform public.enregistrer_conseil(t1, format('[{"inscription_id":"%s","appreciation":"Bon trimestre","heures_absence":2},{"inscription_id":"%s","distinction":"tableau_honneur"}]', i6, i7)::jsonb);
    perform pg_temp.refus('3 invalide', format('select public.enregistrer_conseil(%L, ''[{"inscription_id":"%s","sanction":"prison"}]'')', t1, i6), 'conseil_invalide');

    -- 4 : contenu. Felicitations d'office a 15,2 ; choix du conseil pour l'eleve 7.
    j := public.lire_bulletins(k, t1);
    c := j->'eleves'->0->'contenu';
    if (j->'droits'->>'cloturer')::boolean or not (j->'droits'->>'conseil')::boolean
       or j->'droits'->'matieres' <> to_jsonb(array[maths]) then
        raise exception '4 droits : %', j->'droits';
    end if;
    select x.o->'contenu' into c from jsonb_array_elements(j->'eleves') x (o) where x.o->>'inscription_id' = i6::text;
    if round((c->>'moyenne')::numeric, 2) <> 15.2 or c->>'rang' <> '1' or c->>'distinction' <> 'felicitations'
       or c->>'appreciation' <> 'Bon trimestre' or c->>'heures_absence' <> '2'
       or (c->>'points')::numeric <> 76 or (c->>'coefficients')::numeric <> 5
       or c->'matieres'->0->>'appreciation' <> 'Tres regulier' or c->'matieres'->1->>'appreciation' <> 'Très bien'
       or c->'matieres'->0->>'professeur' <> 'Prof TEST' or c->'annuelle' <> 'null'::jsonb
       or c->'classe'->>'professeur_principal' <> 'Prof TEST' then
        raise exception '4 contenu : %', c;
    end if;
    select x.o->'contenu' into c from jsonb_array_elements(j->'eleves') x (o) where x.o->>'inscription_id' = i7::text;
    if c->>'distinction' <> 'tableau_honneur' then raise exception '4 choix : %', c; end if;

    -- 5 : cloture reservee ; dans l'ordre des periodes.
    foreach n in array array[3, 4, 6] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('5', format('select public.cloturer_periode(%L)', t1), 'cloture_reservee');
    end loop;
    perform pg_temp.compte(2);
    perform pg_temp.refus('5 ordre', format('select public.cloturer_periode(%L)', t2), 'periode_precedente_ouverte');
    perform pg_temp.refus('5 publier', format('select public.publier_bulletins(%L, true)', t1), 'periode_ouverte');
    if public.cloturer_periode(t1) <> 2 or public.cloturer_periode(t1) <> 0 then raise exception '5 nombre'; end if;

    -- 6 : tout est verrouille.
    perform pg_temp.refus('6 conseil', format('select public.enregistrer_conseil(%L, ''[]'')', t1), 'periode_close');
    perform pg_temp.refus('6 referentiel', format('update public.maquette_pedagogique set coefficient = 9 where classe_id = %L', k), 'referentiel_verrouille');
    perform pg_temp.compte(4);
    perform pg_temp.refus('6 note', format('select public.enregistrer_notes_evaluation(%L, ''[{"inscription_id":"%s","statut":"note","valeur":20}]'')', v, i6), 'periode_close');
    perform pg_temp.refus('6 retrait', format('select public.publier_evaluation(%L, false)', v), 'periode_close');
    perform pg_temp.refus('6 suppression', format('select public.supprimer_evaluation(%L)', v), 'periode_close');
    perform pg_temp.refus('6 creation', format('select public.enregistrer_evaluation(%L, null, %L, %L, ''devoir'', null, current_date, 20)', k, maths, t1), 'periode_close');
    perform pg_temp.refus('6 appreciation', format('select public.enregistrer_appreciations(%L, %L, ''[]'')', t1, maths), 'periode_close');
    perform public.enregistrer_evaluation(k, null, maths, t2, 'devoir', null, current_date, 20);

    -- 7 : la famille ne voit rien avant la publication.
    perform pg_temp.compte(6);
    if exists (select 1 from public.mes_bulletins()) then raise exception '7 : visible avant publication'; end if;
    perform pg_temp.compte(1);
    perform public.publier_bulletins(t1, true);
    perform pg_temp.compte(6);
    select count(*), min(b.contenu->>'moyenne')::numeric into n, c from public.mes_bulletins() b;
    if n <> 1 or (c #>> '{}')::numeric <> 15.2 then raise exception '7 eleve : % %', n, c; end if;
    perform pg_temp.refus('7 autre', 'select * from public.mes_bulletins((select e.id from public.eleve e limit 1))', 'parent_link_required');

    -- 8 : reouverture avec motif : bulletins retires, notes modifiables.
    perform pg_temp.compte(2);
    perform pg_temp.refus('8 motif', format('select public.rouvrir_periode(%L, '' '')', t1), 'motif_requis');
    perform public.rouvrir_periode(t1, 'Erreur de note');
    perform pg_temp.compte(6);
    if exists (select 1 from public.mes_bulletins()) then raise exception '8 : visible apres reouverture'; end if;
    perform pg_temp.compte(4);
    perform public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"note","valeur":18}]', i6)::jsonb);
    j := public.lire_bulletins(k, t1);
    if jsonb_array_length(j->'journal') <> 3 or j->'journal'->0->>'motif' <> 'Erreur de note' or j->>'close_le' is not null then
        raise exception '8 journal : %', j->'journal';
    end if;

    -- 9 : reglages.
    perform pg_temp.refus('9 prof', 'select public.regler_bulletins(''d4510000-0000-4000-8000-000000000001'', null, 12, 13, 14, 10)', 'cloture_reservee');
    perform pg_temp.compte(1);
    perform pg_temp.refus('9 ordre', 'select public.regler_bulletins(''d4510000-0000-4000-8000-000000000001'', null, 15, 13, 14, 10)', 'reglages_invalides');
    perform public.regler_bulletins('d4510000-0000-4000-8000-000000000001', 'BP 45', 11, 13, 17, 10);
end;
$$;
reset role;

-- Le brouillon du T2 cree au cas 6 n'est pas publie : il ne compte pas.
do $$
declare
    t constant text := 'd4550000-0000-4000-8000-00000000000';
    i6 constant uuid := 'd4570000-0000-4000-8000-000000000006';
    c jsonb;
    n integer;
begin
    -- 10 : derniere periode : moyenne annuelle et decision.
    perform pg_temp.compte(1);
    for n in 1..2 loop perform public.cloturer_periode((t || n)::uuid); end loop;
    perform public.enregistrer_conseil((t || 3)::uuid, format('[{"inscription_id":"%s","decision":"passe"}]', i6)::jsonb);
    perform public.cloturer_periode((t || 3)::uuid);
    perform pg_temp.refus('10 ordre', format('select public.rouvrir_periode(%L, ''Erreur'')', t || 1), 'periode_suivante_close');
    perform public.publier_bulletins((t || 3)::uuid, true);
    select b.contenu into c from public.bulletin b where b.trimestre_id = (t || 3)::uuid and b.inscription_id = i6;
    -- T1 : maths 16, donc 16 ; annee (16 + 15,2 + 15,2) / 3.
    if round((c->'annuelle'->>'moyenne')::numeric, 4) <> 15.4667 or c->'annuelle'->>'etat' <> 'complete'
       or c->>'decision' <> 'passe' or jsonb_array_length(c->'bilans') <> 3 or c->>'distinction' <> 'encouragements'
       or c->'ecole'->>'entete' <> 'BP 45' then
        raise exception '10 : %', c;
    end if;

    -- 11 : le parent lie lit celui de son enfant, pas des autres.
    perform pg_temp.compte(8);
    select count(*) into n from public.mes_bulletins((select e.id from public.eleve e where e.utilisateur_id = 'd4500000-0000-4000-8000-000000000006'));
    if n <> 1 then raise exception '11 parent : %', n; end if;
    perform pg_temp.refus('11', 'select * from public.mes_bulletins((select e.id from public.eleve e where e.utilisateur_id = ''d4500000-0000-4000-8000-000000000007''))', 'parent_link_required');

    -- 12 : un eleve supprime son compte malgre les periodes closes.
    perform pg_temp.compte(6);
    perform public.supprimer_mon_compte('SUPPRIMER');
    if exists (select 1 from public.bulletin b where b.inscription_id = i6) then raise exception '12'; end if;
end;
$$;

do $$
begin
    if exists (select 1 from unnest(array['bulletin', 'bulletin_periode', 'bulletin_conseil', 'bulletin_appreciation', 'journal_bulletin']) x
                where has_table_privilege('authenticated', 'public.' || x, 'select'))
       or has_function_privilege('authenticated', 'public.contenu_bulletins(uuid)', 'execute')
       or has_function_privilege('anon', 'public.mes_bulletins(uuid)', 'execute')
       or exists (select 1 from pg_proc p where p.oid in ('public.lire_bulletins(uuid, uuid)'::regprocedure,
            'public.mes_bulletins(uuid)'::regprocedure) and p.provolatile <> 's') then
        raise exception '13 : droits ou volatilite incorrects.';
    end if;
end;
$$;

rollback;
