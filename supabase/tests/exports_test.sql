-- Regression 0051 : exports et journal des telechargements.
-- A executer apres 0051 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d5100000-0000-4000-8000-00000000000' || n)::uuid, 't51-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d5100000-0000-4000-8000-000000000001', 'd5100000-0000-4000-8000-000000000002', 'd5100000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d5100000-0000-4000-8000-000000000004', 'd5100000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d5110000-0000-4000-8000-000000000001', 'Ecole T51', 'Ville', 'ceg', 'd5100000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d5110000-0000-4000-8000-000000000001', 'd5100000-0000-4000-8000-000000000002', 'd5100000-0000-4000-8000-000000000001', 'censeur'),
    ('d5110000-0000-4000-8000-000000000001', 'd5100000-0000-4000-8000-000000000003', 'd5100000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d5120000-0000-4000-8000-000000000001', 'd5110000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d5120000-0000-4000-8000-000000000002', 'd5110000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d5130000-0000-4000-8000-000000000004', 'd5100000-0000-4000-8000-000000000004', 'd5110000-0000-4000-8000-000000000001'),
    ('d5130000-0000-4000-8000-000000000005', 'd5100000-0000-4000-8000-000000000005', 'd5110000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd5120000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd5130000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd5110000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d5140000-0000-4000-8000-000000000001', 'A Maths T51', 'T51M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd5110000-0000-4000-8000-000000000001', 'd5120000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd5140000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd5120000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd5140000-0000-4000-8000-000000000001'::uuid, 'd5130000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd5130000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d5150000-0000-4000-8000-00000000000' || n)::uuid, 'd5120000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d5160000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd5110000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d5100000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d5170000-0000-4000-8000-00000000000' || n)::uuid, ('d5160000-0000-4000-8000-00000000000' || n)::uuid,
       'd5120000-0000-4000-8000-000000000001', 'd5110000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd5100000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd5100000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd5100000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d5100000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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

-- Notes de maths de l'eleve 6 : 15, 14, puis 9 et 8 : baisse. L'eleve 7 reste a 13.
insert into public.evaluation (id, classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, publiee_le)
select ('d5180000-0000-4000-8000-00000000000' || n)::uuid, 'd5120000-0000-4000-8000-000000000001',
       'd5140000-0000-4000-8000-000000000001', 'd5150000-0000-4000-8000-000000000001', 'interrogation', 'I' || n,
       current_date - 50 + n * 10, case when n < 5 then now() end from generate_series(1, 5) n;
insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
select ('d5180000-0000-4000-8000-00000000000' || n)::uuid, i.id, 'note', case when i.k = 7 then 13 else (array[15, 14, 9, 8, 0])[n] end
  from generate_series(1, 5) n, (values (6, 'd5170000-0000-4000-8000-000000000006'::uuid), (7, 'd5170000-0000-4000-8000-000000000007'::uuid)) i (k, id);
insert into public.appel (id, classe_id, matiere_id, jour, heure_debut, heure_fin)
select ('d5190000-0000-4000-8000-00000000000' || n)::uuid, 'd5120000-0000-4000-8000-000000000001',
       'd5140000-0000-4000-8000-000000000001', current_date - 1, make_time(8 + n, 0, 0), make_time(9 + n, 0, 0) from generate_series(1, 2) n;
insert into public.appel_absence (appel_id, inscription_id, statut)
select ('d5190000-0000-4000-8000-00000000000' || n)::uuid, 'd5170000-0000-4000-8000-000000000006', 'absent' from generate_series(1, 2) n;


insert into public.liste_eleve (classe_id, nom, prenom, date_naissance, inscription_id) values
    ('d5120000-0000-4000-8000-000000000001', 'AAA', 'Absente', '2014-05-06', null),
    ('d5120000-0000-4000-8000-000000000001', 'Six', 'Eleve', '2014-01-02', 'd5170000-0000-4000-8000-000000000006');

create function pg_temp.export(p_type text, p_matiere uuid default null, p_rang integer default null) returns jsonb language sql as $$
    select public.exporter_classe('d5120000-0000-4000-8000-000000000001', p_type, p_matiere, p_rang);
$$;

set local role authenticated;
do $$
declare
    m constant uuid := 'd5140000-0000-4000-8000-000000000001';
    ec constant uuid := 'd5110000-0000-4000-8000-000000000001';
    r jsonb; n integer; t text; con uuid := pg_temp.conduite();
begin
    -- 1 : familles et autres classes : rien.
    foreach n in array array[6, 8] loop
        perform pg_temp.compte(n);
        foreach t in array array['liste', 'notes', 'moyennes', 'absences'] loop
            perform pg_temp.refus('1 ' || t, format('select pg_temp.export(%L, %L, 0)', t, m), 'classe_non_geree');
        end loop;
        perform pg_temp.refus('1 choix', 'select public.exports_classe(''d5120000-0000-4000-8000-000000000001'')', 'classe_non_geree');
        perform pg_temp.refus('1 journal', format('select public.lister_exports(%L)', ec), 'journal_reserve');
    end loop;

    -- 2 : le professeur : sa liste et sa matiere seulement.
    perform pg_temp.compte(4);
    r := public.exports_classe('d5120000-0000-4000-8000-000000000001');
    if (r->>'direction')::boolean or jsonb_array_length(r->'matieres') <> 1 or r->'matieres'->0->>'id' <> m::text or jsonb_array_length(r->'periodes') <> 3 then raise exception '2 choix : %', r; end if;
    perform pg_temp.refus('2 moyennes', 'select pg_temp.export(''moyennes'', null, 0)', 'export_reserve');
    perform pg_temp.refus('2 absences', 'select pg_temp.export(''absences'')', 'export_reserve');
    perform pg_temp.refus('2 autre matiere', format('select pg_temp.export(''notes'', %L)', con), 'export_reserve');
    perform pg_temp.refus('2 sans matiere', 'select pg_temp.export(''notes'')', 'export_reserve');
    perform pg_temp.refus('2 type', 'select pg_temp.export(''tout'')', 'export_invalide');
    r := pg_temp.export('notes', m);
    -- 4 evaluations publiees (le brouillon n'y est pas), 3 periodes et l'annee.
    if jsonb_array_length(r->'colonnes') <> 10 or jsonb_array_length(r->'lignes') <> 2 or r->>'detail' <> 'A Maths T51'
       or not exists (select 1 from jsonb_array_elements(r->'lignes') l where l->2 = '15' and l->3 = '14' and l->4 = '9' and l->5 = '8' and jsonb_array_length(l) = 10) then raise exception '2 notes : %', r; end if;
    -- 5 : professeur de la classe, pas principal : la liste sans date de naissance.
    perform pg_temp.compte(5);
    r := pg_temp.export('liste');
    if jsonb_array_length(r->'colonnes') <> 3 or r::text like '%2014%' or jsonb_array_length(r->'lignes') <> 3 then raise exception '2 liste : %', r; end if;
    perform pg_temp.refus('2 journal', format('select public.lister_exports(%L)', ec), 'journal_reserve');

    -- 3 : la direction : tout, surveillant compris.
    perform pg_temp.compte(3);
    if jsonb_array_length(public.exports_classe('d5120000-0000-4000-8000-000000000001')->'matieres') <> 2 then raise exception '3 matieres'; end if;
    r := pg_temp.export('liste');
    if r->'lignes'->0 <> '["AAA", "Absente", "2014-05-06", "Pas encore inscrit"]' or jsonb_array_length(r->'lignes') <> 3 or r::text not like '%2014-01-02%' then raise exception '3 liste : %', r; end if;
    r := pg_temp.export('absences');
    if jsonb_array_length(r->'lignes') <> 2 or r->'lignes'->0->>1 <> '09:00' or r->'lignes'->0->>5 <> 'Absent' or r->'lignes'->0->>6 <> 'Non' then raise exception '3 absences : %', r; end if;
    r := pg_temp.export('moyennes', null, 1);
    if jsonb_array_length(r->'colonnes') <> 7 or jsonb_array_length(r->'lignes') <> 2 or r->>'detail' <> 'T1' or r->'lignes'->0->>4 <> 'Incomplète' then raise exception '3 moyennes : %', r; end if;
    if pg_temp.export('moyennes', null, 0)->>'detail' <> 'Année' then raise exception '3 annee'; end if;
    perform pg_temp.refus('3 periode', 'select pg_temp.export(''moyennes'', null, 4)', 'periode_invalide');
    perform pg_temp.refus('3 periode vide', 'select pg_temp.export(''moyennes'')', 'periode_invalide');
    perform pg_temp.refus('3 matiere', 'select pg_temp.export(''notes'', gen_random_uuid())', 'matiere_invalide');

    -- 4 : chaque fichier a sa trace, les refus non ; seul le directeur la lit.
    foreach n in array array[2, 3] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('4 journal ' || n, format('select public.lister_exports(%L)', ec), 'journal_reserve');
    end loop;
    perform pg_temp.compte(1);
    r := public.lister_exports(ec);
    if jsonb_array_length(r) <> 6 or r->5->>'type' <> 'notes' or r->5->>'auteur' <> 'Prof TEST' or r->5->>'classe' <> '6e A'
       or r->5->>'detail' <> 'A Maths T51' or (r->5->>'nb_lignes')::integer <> 2 then raise exception '4 : %', r; end if;
end;
$$;
reset role;

-- 5 : la trace survit a la classe ; aucune porte directe.
do $$
begin
    if (select confdeltype from pg_constraint where conname = 'journal_export_classe_id_fkey') <> 'n'
       or has_table_privilege('authenticated', 'public.journal_export', 'select')
       or has_function_privilege('anon', 'public.exporter_classe(uuid, text, uuid, integer)', 'execute') then
        raise exception '5 : droits incorrects.';
    end if;
end;
$$;
rollback;
