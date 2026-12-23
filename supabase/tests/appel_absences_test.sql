-- Regression 0046 : appel, absences, justification et heures du bulletin.
-- A executer apres 0046 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4600000-0000-4000-8000-00000000000' || n)::uuid, 't46-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4600000-0000-4000-8000-000000000001', 'd4600000-0000-4000-8000-000000000002', 'd4600000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d4600000-0000-4000-8000-000000000004', 'd4600000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4610000-0000-4000-8000-000000000001', 'Ecole T46', 'Ville', 'ceg', 'd4600000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4610000-0000-4000-8000-000000000001', 'd4600000-0000-4000-8000-000000000002', 'd4600000-0000-4000-8000-000000000001', 'censeur'),
    ('d4610000-0000-4000-8000-000000000001', 'd4600000-0000-4000-8000-000000000003', 'd4600000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4620000-0000-4000-8000-000000000001', 'd4610000-0000-4000-8000-000000000001', '6e A', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4630000-0000-4000-8000-000000000004', 'd4600000-0000-4000-8000-000000000004', 'd4610000-0000-4000-8000-000000000001'),
    ('d4630000-0000-4000-8000-000000000005', 'd4600000-0000-4000-8000-000000000005', 'd4610000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd4620000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd4630000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd4610000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d4640000-0000-4000-8000-000000000001', 'A Maths T46', 'T46M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd4610000-0000-4000-8000-000000000001', 'd4620000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd4640000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd4620000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd4640000-0000-4000-8000-000000000001'::uuid, 'd4630000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd4630000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d4650000-0000-4000-8000-00000000000' || n)::uuid, 'd4620000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4660000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd4610000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d4600000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4670000-0000-4000-8000-00000000000' || n)::uuid, ('d4660000-0000-4000-8000-00000000000' || n)::uuid,
       'd4620000-0000-4000-8000-000000000001', 'd4610000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd4600000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd4600000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd4600000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4600000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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


-- Periode 1 : dates resserrees autour d'aujourd'hui ; un cours de maths prevu ce jour.
update public.trimestre set date_debut = public.aujourdhui_ecole() - 30, date_fin = public.aujourdhui_ecole() + 30
 where id = 'd4650000-0000-4000-8000-000000000001';
update public.trimestre set date_debut = date_debut + 400, date_fin = date_fin + 400
 where id in ('d4650000-0000-4000-8000-000000000002', 'd4650000-0000-4000-8000-000000000003');
insert into public.emploi_du_temps (classe_id, matiere_id, jour_semaine, heure_debut, heure_fin) values
    ('d4620000-0000-4000-8000-000000000001', 'd4640000-0000-4000-8000-000000000001',
     extract(isodow from public.aujourdhui_ecole()), '08:00', '10:00');
create function pg_temp.jour(n integer) returns date language sql security definer as $$ select public.aujourdhui_ecole() - n; $$;
create function pg_temp.appel(p_jour integer, p_debut text, p_fin text, p_lignes text) returns text language sql as $$
    select format('select public.enregistrer_appel(''d4620000-0000-4000-8000-000000000001'', ''d4640000-0000-4000-8000-000000000001'', %L, %L, %L, %L)',
                  pg_temp.jour(p_jour), p_debut, p_fin, p_lignes);
$$;
-- Eleve 6, vu par lui-meme (proprietaire du script : la table eleve est protegee).
create function pg_temp.eleve(n integer) returns uuid language sql security definer as $$
    select e.id from public.eleve e where e.utilisateur_id = ('d4600000-0000-4000-8000-00000000000' || n)::uuid;
$$;

set local role authenticated;
do $$
declare
    k constant uuid := 'd4620000-0000-4000-8000-000000000001';
    ecole constant uuid := 'd4610000-0000-4000-8000-000000000001';
    t1 constant uuid := 'd4650000-0000-4000-8000-000000000001';
    i6 constant text := 'd4670000-0000-4000-8000-000000000006';
    i7 constant text := 'd4670000-0000-4000-8000-000000000007';
    absent6 constant text := '[{"inscription_id":"d4670000-0000-4000-8000-000000000006","statut":"absent"}]';
    j jsonb;
    v uuid;
    n integer;
begin
    -- 1 : la seance prevue apparait ; le professeur de conduite ne peut pas y faire l'appel.
    perform pg_temp.compte(4);
    j := public.lire_appel(k, pg_temp.jour(0));
    if jsonb_array_length(j->'seances') <> 1 or j->'seances'->0->>'appel_id' is not null
       or not (j->'seances'->0->>'modifiable')::boolean or jsonb_array_length(j->'eleves') <> 2
       or jsonb_array_length(j->'matieres') <> 1 then
        raise exception '1 : %', j;
    end if;
    perform pg_temp.compte(5);
    if (public.lire_appel(k, pg_temp.jour(0))->'seances'->0->>'modifiable')::boolean then raise exception '1 autre matiere'; end if;
    foreach n in array array[5, 6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 refus', pg_temp.appel(0, '08:00', '10:00', '[]'), 'appel_non_autorise');
    end loop;
    foreach n in array array[6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 lecture', format('select public.lire_appel(%L, %L)', k, pg_temp.jour(0)), 'classe_non_geree');
        perform pg_temp.refus('1 liste', format('select public.lister_absences(null, %L, %L, %L)', k, pg_temp.jour(9), pg_temp.jour(0)), 'classe_non_geree');
    end loop;

    -- 2 : appel du professeur ; le refaire ne cree pas de doublon.
    perform pg_temp.compte(4);
    execute pg_temp.appel(0, '08:00', '10:00', format('[{"inscription_id":"%s","statut":"absent"},{"inscription_id":"%s","statut":"retard"}]', i6, i7)) into v;
    j := public.lire_appel(k, pg_temp.jour(0));
    if jsonb_array_length(j->'seances') <> 1 or j->'seances'->0->>'appel_id' <> v::text
       or jsonb_array_length(j->'seances'->0->'absences') <> 2 or j->'seances'->0->>'auteur' <> 'Prof TEST' then
        raise exception '2 : %', j->'seances';
    end if;

    -- 3 : saisies refusees.
    perform pg_temp.refus('3 futur', pg_temp.appel(-1, '08:00', '10:00', '[]'), 'date_invalide');
    perform pg_temp.refus('3 ancien', pg_temp.appel(8, '08:00', '10:00', '[]'), 'date_invalide');
    perform pg_temp.refus('3 horaire', pg_temp.appel(0, '10:00', '10:00', '[]'), 'horaire_invalide');
    perform pg_temp.refus('3 statut', pg_temp.appel(0, '08:00', '10:00', replace(absent6, 'absent', 'malade')), 'appel_invalide');
    perform pg_temp.refus('3 eleve', pg_temp.appel(0, '08:00', '10:00', replace(absent6, 'd467', 'd999')), 'eleve_hors_classe');
    perform pg_temp.refus('3 justifier', format('select public.justifier_absences(''[{"appel_id":"%s","inscription_id":"%s"}]'', true, null)', v, i6), 'justification_reservee');
    perform pg_temp.refus('3 ecole', format('select public.lister_absences(%L, null, %L, %L)', ecole, pg_temp.jour(9), pg_temp.jour(0)), 'classe_non_geree');

    -- 4 : le surveillant fait un appel ancien, voit toute l'ecole et justifie ; rien d'autre.
    perform pg_temp.compte(3);
    execute pg_temp.appel(10, '15:00', '16:30', format('[{"inscription_id":"%s","statut":"absent"},{"inscription_id":"%s","statut":"retard"}]', i6, i7));
    if jsonb_array_length(public.lister_absences(ecole, null, pg_temp.jour(20), pg_temp.jour(0))) <> 4 then raise exception '4 liste'; end if;
    perform public.justifier_absences(format('[{"appel_id":"%s","inscription_id":"%s"}]', v, i6)::jsonb, true, ' Malade ');
    perform pg_temp.refus('4 inconnue', format('select public.justifier_absences(''[{"appel_id":"%s","inscription_id":"%s"}]'', true, null)', t1, i6), 'justification_reservee');
    perform pg_temp.refus('4 cloture', format('select public.cloturer_periode(%L)', t1), 'cloture_reservee');
    perform pg_temp.refus('4 dates', format('select public.lister_absences(%L, null, %L, %L)', ecole, pg_temp.jour(200), pg_temp.jour(0)), 'date_invalide');

    -- 5 : refaire l'appel garde la justification et retire l'eleve present.
    perform pg_temp.compte(4);
    execute pg_temp.appel(0, '08:00', '10:00', absent6);
    j := public.lister_absences(null, k, pg_temp.jour(0), pg_temp.jour(0));
    if jsonb_array_length(j) <> 1 or not (j->0->>'justifie')::boolean or j->0->>'motif' <> 'Malade' then
        raise exception '5 : %', j;
    end if;

    -- 6 : l'eleve et son parent lisent ; pas ceux d'un autre.
    perform pg_temp.compte(6);
    if jsonb_array_length(public.mes_absences()) <> 2 then raise exception '6 eleve'; end if;
    perform pg_temp.compte(7);
    if jsonb_array_length(public.mes_absences()) <> 1 then raise exception '6 autre eleve'; end if;
    perform pg_temp.compte(8);
    if jsonb_array_length(public.mes_absences(pg_temp.eleve(6))) <> 2 then raise exception '6 parent'; end if;
    perform pg_temp.refus('6 autre', format('select public.mes_absences(%L)', pg_temp.eleve(7)), 'parent_link_required');

    -- 7 : bulletin : 2 h + 1 h 30, soit 4 ; un retard ne compte pas ; le conseil peut corriger.
    perform pg_temp.compte(4);
    j := public.lire_bulletins(k, t1)->'eleves';
    select x.o into j from jsonb_array_elements(j) x (o) where x.o->>'inscription_id' = i6;
    if j->'contenu'->>'heures_absence' <> '4' or j->>'heures_saisies' is not null then raise exception '7 : %', j; end if;
    select x.o into j from jsonb_array_elements(public.lire_bulletins(k, t1)->'eleves') x (o) where x.o->>'inscription_id' = i7;
    if j->'contenu'->>'heures_absence' <> '0' then raise exception '7 present : %', j; end if;
    select x.o into j from jsonb_array_elements(public.lire_bulletins(k, 'd4650000-0000-4000-8000-000000000002')->'eleves') x (o) where x.o->>'inscription_id' = i6;
    if j->'contenu'->>'heures_absence' is not null then raise exception '7 sans appel : %', j; end if;
    perform public.enregistrer_conseil(t1, format('[{"inscription_id":"%s","heures_absence":1}]', i6)::jsonb);
    select x.o into j from jsonb_array_elements(public.lire_bulletins(k, t1)->'eleves') x (o) where x.o->>'inscription_id' = i6;
    if j->'contenu'->>'heures_absence' <> '1' or j->>'heures_saisies' <> '1' then raise exception '7 conseil : %', j; end if;
end;
$$;
reset role;

-- 8 : periode close : appel verrouille, justification possible.
insert into public.bulletin_periode (trimestre_id, clos_le) values ('d4650000-0000-4000-8000-000000000001', now());
set local role authenticated;
do $$
declare
    k constant uuid := 'd4620000-0000-4000-8000-000000000001';
    a jsonb;
begin
    perform pg_temp.compte(3);
    a := public.lister_absences(null, k, pg_temp.jour(0), pg_temp.jour(0))->0;
    perform pg_temp.refus('8 appel', pg_temp.appel(0, '08:00', '10:00', '[]'), 'periode_close');
    perform pg_temp.refus('8 suppression', format('select public.supprimer_appel(%L)', a->>'appel_id'), 'periode_close');
    if (public.lire_appel(k, pg_temp.jour(0))->'seances'->0->>'modifiable')::boolean then raise exception '8 modifiable'; end if;
    perform public.justifier_absences(jsonb_build_array(a), false, 'ignore');
    a := public.lister_absences(null, k, pg_temp.jour(0), pg_temp.jour(0))->0;
    if (a->>'justifie')::boolean or a->>'motif' is not null then raise exception '8 : %', a; end if;
end;
$$;
reset role;
delete from public.bulletin_periode where trimestre_id = 'd4650000-0000-4000-8000-000000000001';

-- 9 : suppression de l'appel par le professeur ; compte supprime malgre ses absences ; droits.
set local role authenticated;
do $$
declare v uuid;
begin
    perform pg_temp.compte(4);
    v := (public.lire_appel('d4620000-0000-4000-8000-000000000001', pg_temp.jour(0))->'seances'->0->>'appel_id')::uuid;
    perform public.supprimer_appel(v);
    perform pg_temp.refus('9', format('select public.supprimer_appel(%L)', v), 'appel_introuvable');
    perform pg_temp.compte(6);
    perform public.supprimer_mon_compte('SUPPRIMER');
end;
$$;
reset role;
do $$
begin
    if exists (select 1 from public.appel_absence x where x.inscription_id = 'd4670000-0000-4000-8000-000000000006') then
        raise exception '9 compte';
    end if;
    if has_table_privilege('authenticated', 'public.appel', 'select')
       or has_table_privilege('authenticated', 'public.appel_absence', 'select')
       or has_function_privilege('authenticated', 'public.contenu_bulletins(uuid)', 'execute')
       or has_function_privilege('authenticated', 'public.heures_absence(uuid, uuid)', 'execute')
       or has_function_privilege('anon', 'public.mes_absences(uuid)', 'execute')
       or exists (select 1 from pg_proc p where p.provolatile <> 's' and p.oid in (
            'public.lire_appel(uuid, date)'::regprocedure, 'public.mes_absences(uuid)'::regprocedure,
            'public.lister_absences(uuid, uuid, date, date)'::regprocedure, 'public.lire_bulletins(uuid, uuid)'::regprocedure)) then
        raise exception '10 : droits ou volatilite incorrects.';
    end if;
end;
$$;

rollback;
