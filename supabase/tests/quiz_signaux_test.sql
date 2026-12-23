-- Regression 0049 : eleves a surveiller et quiz de classe.
-- A executer apres 0049 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4900000-0000-4000-8000-00000000000' || n)::uuid, 't49-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4900000-0000-4000-8000-000000000001', 'd4900000-0000-4000-8000-000000000002', 'd4900000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d4900000-0000-4000-8000-000000000004', 'd4900000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4910000-0000-4000-8000-000000000001', 'Ecole T49', 'Ville', 'ceg', 'd4900000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4910000-0000-4000-8000-000000000001', 'd4900000-0000-4000-8000-000000000002', 'd4900000-0000-4000-8000-000000000001', 'censeur'),
    ('d4910000-0000-4000-8000-000000000001', 'd4900000-0000-4000-8000-000000000003', 'd4900000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4920000-0000-4000-8000-000000000001', 'd4910000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d4920000-0000-4000-8000-000000000002', 'd4910000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4930000-0000-4000-8000-000000000004', 'd4900000-0000-4000-8000-000000000004', 'd4910000-0000-4000-8000-000000000001'),
    ('d4930000-0000-4000-8000-000000000005', 'd4900000-0000-4000-8000-000000000005', 'd4910000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd4920000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd4930000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd4910000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d4940000-0000-4000-8000-000000000001', 'A Maths T49', 'T49M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd4910000-0000-4000-8000-000000000001', 'd4920000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd4940000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd4920000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd4940000-0000-4000-8000-000000000001'::uuid, 'd4930000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd4930000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d4950000-0000-4000-8000-00000000000' || n)::uuid, 'd4920000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4960000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd4910000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d4900000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4970000-0000-4000-8000-00000000000' || n)::uuid, ('d4960000-0000-4000-8000-00000000000' || n)::uuid,
       'd4920000-0000-4000-8000-000000000001', 'd4910000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd4900000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd4900000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd4900000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4900000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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

-- Notes de maths de l'eleve 6 : 15, 14, puis 9 et 8 : baisse. L'eleve 7 reste a 13.
insert into public.evaluation (id, classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, publiee_le)
select ('d4980000-0000-4000-8000-00000000000' || n)::uuid, 'd4920000-0000-4000-8000-000000000001',
       'd4940000-0000-4000-8000-000000000001', 'd4950000-0000-4000-8000-000000000001', 'interrogation', 'I' || n,
       current_date - 50 + n * 10, case when n < 5 then now() end from generate_series(1, 5) n;
insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
select ('d4980000-0000-4000-8000-00000000000' || n)::uuid, i.id, 'note', case when i.k = 7 then 13 else (array[15, 14, 9, 8, 0])[n] end
  from generate_series(1, 5) n, (values (6, 'd4970000-0000-4000-8000-000000000006'::uuid), (7, 'd4970000-0000-4000-8000-000000000007'::uuid)) i (k, id);
insert into public.appel (id, classe_id, matiere_id, jour, heure_debut, heure_fin)
select ('d4990000-0000-4000-8000-00000000000' || n)::uuid, 'd4920000-0000-4000-8000-000000000001',
       'd4940000-0000-4000-8000-000000000001', current_date - 1, make_time(8 + n, 0, 0), make_time(9 + n, 0, 0) from generate_series(1, 2) n;
insert into public.appel_absence (appel_id, inscription_id, statut)
select ('d4990000-0000-4000-8000-00000000000' || n)::uuid, 'd4970000-0000-4000-8000-000000000006', 'absent' from generate_series(1, 2) n;

set local role authenticated;
do $$
declare
    c constant text := '''d4920000-0000-4000-8000-000000000001''';
    m constant text := '''d4940000-0000-4000-8000-000000000001''';
    ec constant text := '''d4910000-0000-4000-8000-000000000001''';
    qs constant text := '''[{"enonce":"1/2 + 1/2 ?","choix":["1","2","1/4"],"bonne":1,"explication":"Meme denominateur"},{"enonce":"3 est pair","choix":["Vrai","Faux"],"bonne":2}]''';
    v uuid; r jsonb; n integer; q1 text; q2 text;
begin
    -- 1 : signaux : professeurs et direction ; ni l'eleve, ni son parent.
    foreach n in array array[1, 3, 4, 5] loop
        perform pg_temp.compte(n);
        r := public.eleves_a_surveiller(null, 'd4920000-0000-4000-8000-000000000001');
        if jsonb_array_length(r) <> 1 or not (r->0->>'urgent')::boolean or (r->0->>'non_justifiees')::integer <> 2
           or (r->0->'baisses'->0->>'avant')::numeric <> 14.5 or (r->0->'baisses'->0->>'apres')::numeric <> 8.5
           or jsonb_array_length(r->0->'notes') <> 4 or (r->0->'notes'->3->>'valeur')::numeric <> 8 then
            raise exception '1 : % %', n, r;
        end if;
    end loop;
    perform pg_temp.refus('1 prof ecole', format('select public.eleves_a_surveiller(%s, null)', ec), 'classe_non_geree');
    foreach n in array array[6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('1 famille', format('select public.eleves_a_surveiller(null, %s)', c), 'classe_non_geree');
        perform pg_temp.refus('1 quiz', format('select public.lister_quiz_classe(%s)', c), 'classe_non_geree');
    end loop;
    perform pg_temp.compte(3);
    if jsonb_array_length(public.eleves_a_surveiller('d4910000-0000-4000-8000-000000000001', null)) <> 1 then raise exception '1 ecole'; end if;

    -- 2 : seul le professeur de la matiere ecrit un quiz et utilise l'IA.
    foreach n in array array[1, 3, 5, 6] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('2 quiz ' || n, format('select public.enregistrer_quiz_classe(null, %s, %s, ''Q'', %s)', c, m, qs), 'cahier_non_autorise');
        perform pg_temp.refus('2 ia ' || n, format('select public.reserver_ia_professeur(%s, %s, 5)', c, m), 'cahier_non_autorise');
    end loop;
    perform pg_temp.compte(4);
    if public.reserver_ia_professeur('d4920000-0000-4000-8000-000000000001', 'd4940000-0000-4000-8000-000000000001', 1) <> 0 then raise exception '2 reste'; end if;
    perform pg_temp.refus('2 quota', format('select public.reserver_ia_professeur(%s, %s, 1)', c, m), 'ia_quota_reached');
    perform public.annuler_ia_professeur();
    perform public.reserver_ia_professeur('d4920000-0000-4000-8000-000000000001', 'd4940000-0000-4000-8000-000000000001', 1);
    perform pg_temp.refus('2 vide', format('select public.enregistrer_quiz_classe(null, %s, %s, ''Q'', ''[]'')', c, m), 'quiz_invalide');
    perform pg_temp.refus('2 bonne', format('select public.enregistrer_quiz_classe(null, %s, %s, ''Q'', ''[{"enonce":"x","choix":["a","b"],"bonne":3}]'')', c, m), 'quiz_invalide');
    perform pg_temp.refus('2 doublon', format('select public.enregistrer_quiz_classe(null, %s, %s, ''Q'', ''[{"enonce":"x","choix":["a"," A"],"bonne":1}]'')', c, m), 'quiz_invalide');
    execute format('select public.enregistrer_quiz_classe(null, %s, %s, ''Fractions'', %s)', c, m, qs) into v;
    execute format('select public.enregistrer_quiz_classe(%L, %s, %s, ''Les fractions'', %s)', v, c, m, qs) into v;

    -- 3 : brouillon invisible ; envoye, l'eleve le voit sans les reponses.
    perform pg_temp.compte(6);
    if jsonb_array_length(public.mes_quiz_classe()) <> 0 or pg_temp.fil('quiz') <> 0 then raise exception '3 brouillon'; end if;
    perform pg_temp.refus('3 ouvrir', format('select public.ouvrir_quiz_classe(%L)', v), 'quiz_introuvable');
    perform pg_temp.refus('3 rendre', format('select public.rendre_quiz_classe(%L, ''[]'')', v), 'quiz_introuvable');
    perform pg_temp.refus('3 publier', format('select public.publier_quiz_classe(%L)', v), 'cahier_non_autorise');
    perform pg_temp.compte(4);
    perform public.publier_quiz_classe(v);
    perform pg_temp.refus('3 fige', format('select public.enregistrer_quiz_classe(%L, %s, %s, ''Q'', %s)', v, c, m, qs), 'quiz_envoye');
    perform pg_temp.compte(6);
    r := public.ouvrir_quiz_classe(v);
    if r->>'titre' <> 'Les fractions' or r::text like '%bonne"%' or r::text like '%explication%' or pg_temp.fil('quiz') <> 1 then raise exception '3 : %', r; end if;
    q1 := r->'questions'->0->>'id'; q2 := r->'questions'->1->>'id';

    -- 4 : une seule copie, corrigee ici ; une question oubliee est fausse.
    perform pg_temp.refus('4 choix', format('select public.rendre_quiz_classe(%L, ''[{"question_id":"%s","choix":3}]'')', v, q2), 'reponses_invalides');
    perform pg_temp.refus('4 deux fois', format('select public.rendre_quiz_classe(%L, ''[{"question_id":"%s","choix":1},{"question_id":"%s","choix":2}]'')', v, q1, q1), 'reponses_invalides');
    r := public.rendre_quiz_classe(v, format('[{"question_id":"%s","choix":1}]', q1)::jsonb);
    if (r->>'bonnes')::integer <> 1 or (r->'questions'->1->>'bonne')::integer <> 2 or r->'questions'->1->>'reponse' is not null then raise exception '4 : %', r; end if;
    perform pg_temp.refus('4 encore', format('select public.rendre_quiz_classe(%L, ''[]'')', v), 'quiz_deja_rendu');
    perform pg_temp.compte(7);
    if public.mes_quiz_classe()->0->>'bonnes' is not null then raise exception '4 autre'; end if;
    perform public.rendre_quiz_classe(v, format('[{"question_id":"%s","choix":2},{"question_id":"%s","choix":2}]', q1, q2)::jsonb);
    perform pg_temp.compte(8);
    r := public.mes_quiz_classe((select x.eleve_id from jsonb_to_recordset(public.mes_nouveautes()->'nouveautes') as x (eleve_id uuid, type text) where x.type = 'quiz'));
    if (r->0->>'bonnes')::integer <> 1 then raise exception '4 parent : %', r; end if;
    perform pg_temp.refus('4 autre enfant', 'select public.mes_quiz_classe(gen_random_uuid())', 'parent_link_required');
    perform pg_temp.refus('4 lire', format('select public.lire_quiz_classe(%L)', v), 'quiz_introuvable');

    -- 5 : resultats de la classe.
    perform pg_temp.compte(3);
    r := public.lire_quiz_classe(v);
    if r->'questions'->0->'repartition' <> '[1, 1, 0]' or r->'questions'->1->'repartition' <> '[0, 1]'
       or (r->'questions'->1->>'nb_reponses')::integer <> 2 or (r->>'modifiable')::boolean or jsonb_array_length(r->'eleves') <> 2 then raise exception '5 : %', r; end if;
    r := public.lister_quiz_classe('d4920000-0000-4000-8000-000000000001')->0;
    if (r->>'nb_copies')::integer <> 2 or (r->>'reussite')::integer <> 50 then raise exception '5 liste : %', r; end if;
    perform pg_temp.refus('5 retrait', format('select public.supprimer_quiz_classe(%L)', v), 'cahier_non_autorise');
    perform pg_temp.compte(4);
    perform public.supprimer_quiz_classe(v);
    perform pg_temp.compte(6);
    if jsonb_array_length(public.mes_quiz_classe()) <> 0 then raise exception '5 retire'; end if;
end;
$$;
reset role;

-- 6 : une baisse de toute la classe (5 eleves et plus) n'accuse personne.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4900000-0000-4000-8000-00000000001' || n)::uuid, 't49-1' || n || '@test.local', now(), '{}' from generate_series(1, 4) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4960000-0000-4000-8000-00000000001' || n)::uuid, e.id, 'd4910000-0000-4000-8000-000000000001', 'actif'
  from generate_series(1, 4) n join public.eleve e on e.utilisateur_id = ('d4900000-0000-4000-8000-00000000001' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4970000-0000-4000-8000-00000000001' || n)::uuid, ('d4960000-0000-4000-8000-00000000001' || n)::uuid,
       'd4920000-0000-4000-8000-000000000001', 'd4910000-0000-4000-8000-000000000001', 'actif' from generate_series(1, 4) n;
insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
select ('d4980000-0000-4000-8000-00000000000' || e)::uuid, ('d4970000-0000-4000-8000-00000000001' || n)::uuid, 'note', (array[15, 14, 9, 8])[e]
  from generate_series(1, 4) e, generate_series(1, 4) n;
do $$
declare r jsonb;
begin
    perform pg_temp.compte(4);
    r := public.eleves_a_surveiller(null, 'd4920000-0000-4000-8000-000000000001');
    if jsonb_array_length(r) <> 1 or jsonb_array_length(r->0->'baisses') <> 0 or (r->0->>'urgent')::boolean then raise exception '6 : %', r; end if;
    if has_table_privilege('authenticated', 'public.quiz_classe_question', 'select') or has_table_privilege('authenticated', 'public.quiz_classe_copie', 'insert')
       or has_function_privilege('anon', 'public.ouvrir_quiz_classe(uuid)', 'execute')
       or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.provolatile <> 's'
                   and p.proname in ('eleves_a_surveiller', 'lister_quiz_classe', 'lire_quiz_classe', 'mes_quiz_classe', 'ouvrir_quiz_classe', 'mes_nouveautes')) then
        raise exception '7 : droits ou volatilite incorrects.';
    end if;
end;
$$;

rollback;
