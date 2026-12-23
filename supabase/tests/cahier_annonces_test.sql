-- Regression 0048 : cahier de texte, documents et annonces.
-- A executer apres 0048 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4800000-0000-4000-8000-00000000000' || n)::uuid, 't48-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4800000-0000-4000-8000-000000000001', 'd4800000-0000-4000-8000-000000000002', 'd4800000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d4800000-0000-4000-8000-000000000004', 'd4800000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4810000-0000-4000-8000-000000000001', 'Ecole T48', 'Ville', 'ceg', 'd4800000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4810000-0000-4000-8000-000000000001', 'd4800000-0000-4000-8000-000000000002', 'd4800000-0000-4000-8000-000000000001', 'censeur'),
    ('d4810000-0000-4000-8000-000000000001', 'd4800000-0000-4000-8000-000000000003', 'd4800000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4820000-0000-4000-8000-000000000001', 'd4810000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d4820000-0000-4000-8000-000000000002', 'd4810000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4830000-0000-4000-8000-000000000004', 'd4800000-0000-4000-8000-000000000004', 'd4810000-0000-4000-8000-000000000001'),
    ('d4830000-0000-4000-8000-000000000005', 'd4800000-0000-4000-8000-000000000005', 'd4810000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd4820000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd4830000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd4810000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d4840000-0000-4000-8000-000000000001', 'A Maths T48', 'T48M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd4810000-0000-4000-8000-000000000001', 'd4820000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd4840000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd4820000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd4840000-0000-4000-8000-000000000001'::uuid, 'd4830000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd4830000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d4850000-0000-4000-8000-00000000000' || n)::uuid, 'd4820000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4860000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd4810000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d4800000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4870000-0000-4000-8000-00000000000' || n)::uuid, ('d4860000-0000-4000-8000-00000000000' || n)::uuid,
       'd4820000-0000-4000-8000-000000000001', 'd4810000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd4800000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd4800000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd4800000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4800000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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

create function pg_temp.fil(p_type text) returns integer language sql as $$
    select count(*)::integer from jsonb_array_elements(public.mes_nouveautes()->'nouveautes') x where x->>'type' = p_type;
$$;

set local role authenticated;
do $$
declare
    c constant text := '''d4820000-0000-4000-8000-000000000001''';
    m constant text := '''d4840000-0000-4000-8000-000000000001''';
    ec constant text := '''d4810000-0000-4000-8000-000000000001''';
    j date := (now() at time zone 'Africa/Porto-Novo')::date;
    v uuid; v2 uuid; d uuid; a uuid; r jsonb; n integer;
begin
    -- 1 : seul le professeur de la matiere ecrit ; direction, collegue et eleve sont refuses.
    foreach n in array array[1, 2, 3, 5, 6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 cahier ' || n, format('select public.enregistrer_cahier(%s, %s, %L, ''x'', null, null)', c, m, j), 'cahier_non_autorise');
        perform pg_temp.refus('1 document ' || n, format('select public.ajouter_document_classe(%s, %s, ''x'', null, ''y'')', c, m), 'cahier_non_autorise');
    end loop;
    perform pg_temp.compte(4);
    perform pg_temp.refus('1 vide', format('select public.enregistrer_cahier(%s, %s, %L, '' '', null, null)', c, m, j), 'texte_invalide');
    perform pg_temp.refus('1 echeance', format('select public.enregistrer_cahier(%s, %s, %L, null, ''x'', null)', c, m, j), 'echeance_invalide');
    perform pg_temp.refus('1 passe', format('select public.enregistrer_cahier(%s, %s, %L, null, ''x'', %L)', c, m, j, j - 1), 'echeance_invalide');
    perform pg_temp.refus('1 date', format('select public.enregistrer_cahier(%s, %s, %L, ''x'', null, null)', c, m, j - 61), 'date_invalide');
    perform pg_temp.refus('1 lien', format('select public.ajouter_document_classe(%s, %s, ''x'', ''javascript:alert(1)'', null)', c, m), 'document_invalide');
    perform pg_temp.refus('1 deux', format('select public.ajouter_document_classe(%s, %s, ''x'', ''https://a.b'', ''y'')', c, m), 'document_invalide');
    v := public.enregistrer_cahier('d4820000-0000-4000-8000-000000000001', 'd4840000-0000-4000-8000-000000000001', j, ' Fractions ', 'Ex. 3', j + 2);
    d := public.ajouter_document_classe('d4820000-0000-4000-8000-000000000001', 'd4840000-0000-4000-8000-000000000001', 'Fiche', null, 'Le cours');
    r := public.lire_cahier('d4820000-0000-4000-8000-000000000001');
    if r->'seances'->0->>'contenu' <> 'Fractions' or not (r->'seances'->0->>'modifiable')::boolean
       or jsonb_array_length(r->'matieres') <> 1 or jsonb_array_length(r->'documents') <> 1 then raise exception '1 : %', r; end if;

    -- 2 : la direction lit ; l'eleve et son parent aussi ; l'autre parent d'eleve non.
    perform pg_temp.compte(3);
    r := public.lire_cahier('d4820000-0000-4000-8000-000000000001');
    if jsonb_array_length(r->'matieres') <> 0 or (r->'seances'->0->>'modifiable')::boolean then raise exception '2 : %', r; end if;
    perform pg_temp.compte(6);
    perform pg_temp.refus('2 eleve', format('select public.lire_cahier(%s)', c), 'classe_non_geree');
    r := public.mon_cahier();
    if r->'travaux'->0->>'travail' <> 'Ex. 3' or (r->'travaux'->0->>'fait')::boolean or jsonb_array_length(r->'seances') <> 1
       or r->'documents'->0->>'contenu' <> 'Le cours' then raise exception '2 : %', r; end if;
    perform public.cocher_travail(v, true); perform public.cocher_travail(v, true);
    if not (public.mon_cahier()->'travaux'->0->>'fait')::boolean then raise exception '2 coche'; end if;
    perform pg_temp.compte(7);
    if (public.mon_cahier()->'travaux'->0->>'fait')::boolean then raise exception '2 autre eleve'; end if;
    perform pg_temp.compte(8);
    r := public.mon_cahier((select x.eleve_id from jsonb_to_recordset(public.mes_nouveautes()->'nouveautes') as x (eleve_id uuid, type text) where x.type = 'travail'));
    if not (r->'travaux'->0->>'fait')::boolean then raise exception '2 parent : %', r; end if;
    perform pg_temp.refus('2 parent coche', format('select public.cocher_travail(%L, false)', v), 'travail_introuvable');
    perform pg_temp.refus('2 autre enfant', 'select public.mon_cahier(gen_random_uuid())', 'parent_link_required');

    -- 3 : meme enonce : la coche reste. Nouvel enonce : elle tombe.
    perform pg_temp.compte(4);
    v2 := public.enregistrer_cahier('d4820000-0000-4000-8000-000000000001', 'd4840000-0000-4000-8000-000000000001', j, 'Suite', 'Ex. 3', j + 3);
    if v2 <> v then raise exception '3 doublon'; end if;
    perform pg_temp.compte(6);
    if not (public.mon_cahier()->'travaux'->0->>'fait')::boolean then raise exception '3 coche perdue'; end if;
    perform pg_temp.compte(4);
    perform public.enregistrer_cahier('d4820000-0000-4000-8000-000000000001', 'd4840000-0000-4000-8000-000000000001', j, 'Suite', 'Ex. 4', j + 3);
    perform pg_temp.compte(6);
    if (public.mon_cahier()->'travaux'->0->>'fait')::boolean then raise exception '3 coche gardee'; end if;

    -- 4 : annonces : directeur et censeur seulement ; la cible est respectee.
    foreach n in array array[3, 4, 6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('4 annonce ' || n, format('select public.publier_annonce(%s, null, null, ''T'', ''M'')', ec), 'annonce_reservee');
    end loop;
    perform pg_temp.compte(2);
    perform pg_temp.refus('4 cible', format('select public.publier_annonce(%s, gen_random_uuid(), null, ''T'', ''M'')', ec), 'cible_invalide');
    perform pg_temp.refus('4 niveau', format('select public.publier_annonce(%s, null, ''Tle'', ''T'', ''M'')', ec), 'cible_invalide');
    a := public.publier_annonce('d4810000-0000-4000-8000-000000000001', null, null, 'Reunion', 'Samedi');
    perform public.publier_annonce('d4810000-0000-4000-8000-000000000001', null, '6e', 'Sortie', 'Mardi');
    perform public.publier_annonce('d4810000-0000-4000-8000-000000000001', 'd4820000-0000-4000-8000-000000000002', null, 'Autre classe', 'Non');
    foreach n in array array[6, 8] loop
        perform pg_temp.compte(n);
        if pg_temp.fil('annonce') <> 2 or pg_temp.fil('travail') <> 1 then raise exception '4 fil % : %', n, public.mes_nouveautes(); end if;
    end loop;
    foreach n in array array[1, 3, 4] loop
        perform pg_temp.compte(n);
        r := public.lister_annonces()->0;
        if jsonb_array_length(r->'annonces') <> 3 or (r->>'peut_publier')::boolean <> (n = 1) then raise exception '4 liste % : %', n, r; end if;
        if n = 3 then perform pg_temp.refus('4 retrait', format('select public.supprimer_annonce(%L)', a), 'annonce_reservee'); end if;
    end loop;
    perform pg_temp.compte(7);
    if jsonb_array_length(public.lister_annonces()) <> 0 then raise exception '4 eleve'; end if;
    perform pg_temp.compte(1);
    perform public.supprimer_annonce(a);
    perform pg_temp.compte(6);
    if pg_temp.fil('annonce') <> 1 then raise exception '4 retiree'; end if;

    -- 5 : seul le professeur retire ce qu'il a ecrit.
    perform pg_temp.refus('5 cahier', format('select public.supprimer_cahier(%L)', v), 'cahier_non_autorise');
    perform pg_temp.refus('5 document', format('select public.supprimer_document_classe(%L)', d), 'cahier_non_autorise');
    perform pg_temp.compte(4);
    perform public.supprimer_cahier(v); perform public.supprimer_document_classe(d);
    if jsonb_array_length(public.lire_cahier('d4820000-0000-4000-8000-000000000001')->'seances') <> 0 then raise exception '5'; end if;
    perform public.enregistrer_cahier('d4820000-0000-4000-8000-000000000001', 'd4840000-0000-4000-8000-000000000001', j, null, 'Ex. 5', j);
end;
$$;
reset role;

-- 6 : l'eleve qui a quitte l'ecole ne voit plus rien ; annee close : lecture seule.
update public.liaison_eleve_etablissement set date_debut = current_date - 9, date_fin = current_date - 1 where id = 'd4860000-0000-4000-8000-000000000006';
update public.classe set annee_close = true where id = 'd4820000-0000-4000-8000-000000000001';
do $$
begin
    perform pg_temp.compte(6);
    if jsonb_array_length(public.mon_cahier()->'travaux') <> 0 or pg_temp.fil('annonce') + pg_temp.fil('travail') <> 0 then raise exception '6 parti'; end if;
    perform pg_temp.compte(4);
    perform pg_temp.refus('6 close', 'select public.enregistrer_cahier(''d4820000-0000-4000-8000-000000000001'', ''d4840000-0000-4000-8000-000000000001'', current_date, ''x'', null, null)', 'annee_close');
    if has_table_privilege('authenticated', 'public.annonce', 'select') or has_table_privilege('authenticated', 'public.cahier_texte', 'select')
       or has_function_privilege('authenticated', 'public.classes_actives_eleve(uuid)', 'execute')
       or has_function_privilege('anon', 'public.mon_cahier(uuid)', 'execute')
       or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.provolatile <> 's'
                   and p.proname in ('lire_cahier', 'mon_cahier', 'lister_annonces', 'mes_nouveautes')) then
        raise exception '7 : droits ou volatilite incorrects.';
    end if;
end;
$$;

rollback;
