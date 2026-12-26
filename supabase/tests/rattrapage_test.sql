-- Regression 0065 : seance de rattrapage d'un quiz de classe.
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d6500000-0000-4000-8000-00000000000' || n)::uuid, 't65-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d6500000-0000-4000-8000-000000000001', 'd6500000-0000-4000-8000-000000000002', 'd6500000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d6500000-0000-4000-8000-000000000004', 'd6500000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d6510000-0000-4000-8000-000000000001', 'Ecole T65', 'Ville', 'ceg', 'd6500000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d6510000-0000-4000-8000-000000000001', 'd6500000-0000-4000-8000-000000000002', 'd6500000-0000-4000-8000-000000000001', 'censeur'),
    ('d6510000-0000-4000-8000-000000000001', 'd6500000-0000-4000-8000-000000000003', 'd6500000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d6520000-0000-4000-8000-000000000001', 'd6510000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d6520000-0000-4000-8000-000000000002', 'd6510000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d6530000-0000-4000-8000-000000000004', 'd6500000-0000-4000-8000-000000000004', 'd6510000-0000-4000-8000-000000000001'),
    ('d6530000-0000-4000-8000-000000000005', 'd6500000-0000-4000-8000-000000000005', 'd6510000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd6520000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd6530000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd6510000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d6540000-0000-4000-8000-000000000001', 'A Maths T65', 'T65M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd6510000-0000-4000-8000-000000000001', 'd6520000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd6540000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd6520000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd6540000-0000-4000-8000-000000000001'::uuid, 'd6530000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd6530000-0000-4000-8000-000000000005') x (m, p);
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d6560000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd6510000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d6500000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d6570000-0000-4000-8000-00000000000' || n)::uuid, ('d6560000-0000-4000-8000-00000000000' || n)::uuid,
       'd6520000-0000-4000-8000-000000000001', 'd6510000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd6500000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd6500000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd6500000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d6500000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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

create function pg_temp.etape(p_question text, p_bonne integer default 1) returns jsonb language sql as $$
    select jsonb_build_object('question_id', p_question, 'rappel', 'On met au meme denominateur.', 'exemple', '1/2 = 2/4',
        'enonce', '1/2 + 1/4 ?', 'choix', jsonb_build_array('3/4', '2/6'), 'bonne', p_bonne, 'explication', '2/4 + 1/4');
$$;

set local role authenticated;
do $$
declare
    c constant uuid := 'd6520000-0000-4000-8000-000000000001';
    m constant uuid := 'd6540000-0000-4000-8000-000000000001';
    v uuid; r jsonb; q1 text; q2 text; rid uuid; n integer; ok jsonb;
begin
    -- Quiz de deux questions : l'eleve 6 rate la 1 et oublie la 2, l'eleve 7 rate la 2.
    perform pg_temp.compte(4);
    v := public.enregistrer_quiz_classe(null, c, m, 'Fractions',
        '[{"enonce":"1/2 + 1/2 ?","choix":["1","2"],"bonne":1},{"enonce":"3 est pair","choix":["Vrai","Faux"],"bonne":2}]');
    r := public.lire_quiz_classe(v);
    q1 := r->'questions'->0->>'id'; q2 := r->'questions'->1->>'id';
    ok := jsonb_build_array(pg_temp.etape(q2), pg_temp.etape(q1));
    perform pg_temp.refus('1 quiz non envoye', format('select public.enregistrer_rattrapage(%L, %L)', v, ok), 'rattrapage_invalide');
    perform public.publier_quiz_classe(v);
    if public.lire_rattrapage(v) is not null then raise exception '1 vide'; end if;
    perform pg_temp.refus('1 publier', format('select public.publier_rattrapage(%L)', v), 'rattrapage_introuvable');

    -- 2 : seances refusees.
    perform pg_temp.refus('2 vide', format('select public.enregistrer_rattrapage(%L, ''[]'')', v), 'rattrapage_invalide');
    perform pg_temp.refus('2 objet', format('select public.enregistrer_rattrapage(%L, ''{}'')', v), 'rattrapage_invalide');
    perform pg_temp.refus('2 double', format('select public.enregistrer_rattrapage(%L, %L)', v, jsonb_build_array(pg_temp.etape(q1), pg_temp.etape(q1))), 'rattrapage_invalide');
    perform pg_temp.refus('2 inconnue', format('select public.enregistrer_rattrapage(%L, %L)', v, jsonb_build_array(pg_temp.etape(gen_random_uuid()::text))), 'rattrapage_invalide');
    perform pg_temp.refus('2 bonne', format('select public.enregistrer_rattrapage(%L, %L)', v, jsonb_build_array(pg_temp.etape(q1, 3))), 'rattrapage_invalide');
    perform pg_temp.refus('2 rappel', format('select public.enregistrer_rattrapage(%L, %L)', v, jsonb_build_array(pg_temp.etape(q1) - 'rappel')), 'rattrapage_invalide');
    perform pg_temp.refus('2 choix', format('select public.enregistrer_rattrapage(%L, %L)', v, jsonb_build_array(pg_temp.etape(q1) || '{"choix":["a"," A"]}')), 'rattrapage_invalide');
    foreach n in array array[1, 3, 5, 6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('2 compte ' || n, format('select public.enregistrer_rattrapage(%L, %L)', v, ok), 'cahier_non_autorise');
    end loop;

    -- 3 : le brouillon se modifie et reste cache.
    perform pg_temp.compte(6);
    perform public.rendre_quiz_classe(v, format('[{"question_id":"%s","choix":2}]', q1)::jsonb);
    perform pg_temp.compte(4);
    perform public.enregistrer_rattrapage(v, jsonb_build_array(pg_temp.etape(q1)));
    perform public.enregistrer_rattrapage(v, ok);
    perform pg_temp.compte(6);
    if public.mes_rattrapages() <> '[]' then raise exception '3 brouillon'; end if;
    perform pg_temp.refus('3 lire', format('select public.lire_rattrapage(%L)', v), 'quiz_introuvable');
    perform pg_temp.compte(4);
    perform public.publier_rattrapage(v);
    perform pg_temp.refus('3 fige', format('select public.enregistrer_rattrapage(%L, %L)', v, ok), 'rattrapage_envoye');

    -- 4 : rien avant le quiz ; ensuite, chacun reprend ce qu'il a rate, dans l'ordre du professeur.
    perform pg_temp.compte(6);
    r := public.mes_rattrapages();
    if (r->0->>'nb_etapes')::integer <> 2 or r->0->>'bonnes' is not null then raise exception '4 : %', r; end if;
    rid := (r->0->>'id')::uuid;
    if public.ouvrir_rattrapage(rid)->'etapes'->0->>'question_id' <> q2 then raise exception '4 ordre'; end if;
    perform pg_temp.compte(7);
    if public.mes_rattrapages() <> '[]' then raise exception '4 avant le quiz'; end if;
    perform pg_temp.refus('4 avant le quiz', format('select public.ouvrir_rattrapage(%L)', rid), 'rattrapage_introuvable');
    perform public.rendre_quiz_classe(v, format('[{"question_id":"%s","choix":1},{"question_id":"%s","choix":1}]', q1, q2)::jsonb);
    r := public.ouvrir_rattrapage(rid);
    if jsonb_array_length(r->'etapes') <> 1 or r->'etapes'->0->>'question_id' <> q2 then raise exception '4 cible : %', r; end if;
    perform pg_temp.compte(8);
    perform pg_temp.refus('4 parent', format('select public.ouvrir_rattrapage(%L)', rid), 'rattrapage_introuvable');

    -- 5 : corrige ici ; on peut refaire.
    perform pg_temp.compte(6);
    perform pg_temp.refus('5 incomplet', format('select public.rendre_rattrapage(%L, ''[{"question_id":"%s","choix":1}]'')', rid, q1), 'reponses_invalides');
    perform pg_temp.refus('5 double', format('select public.rendre_rattrapage(%L, ''[{"question_id":"%s","choix":1},{"question_id":"%s","choix":1}]'')', rid, q1, q1), 'reponses_invalides');
    perform pg_temp.refus('5 texte', format('select public.rendre_rattrapage(%L, ''"x"'')', rid), 'reponses_invalides');
    r := public.rendre_rattrapage(rid, format('[{"question_id":"%s","choix":1},{"question_id":"%s","choix":2}]', q1, q2)::jsonb);
    if r <> '{"bonnes":1,"total":2}' then raise exception '5 : %', r; end if;
    perform public.rendre_rattrapage(rid, format('[{"question_id":"%s","choix":1},{"question_id":"%s","choix":1}]', q1, q2)::jsonb);
    if (public.mes_rattrapages()->0->>'bonnes')::integer <> 2 then raise exception '5 refaire'; end if;

    -- 6 : la direction lit, le professeur retire.
    perform pg_temp.compte(3);
    r := public.lire_rattrapage(v);
    if jsonb_array_length(r->'eleves') <> 2 or (r->>'modifiable')::boolean
       or (select sum((e->>'a_reprendre')::integer) from jsonb_array_elements(r->'eleves') e) <> 3 then raise exception '6 : %', r; end if;
    perform pg_temp.refus('6 retrait', format('select public.supprimer_rattrapage(%L)', v), 'cahier_non_autorise');
    perform pg_temp.compte(4);
    perform public.supprimer_rattrapage(v);
    perform pg_temp.compte(6);
    if public.mes_rattrapages() <> '[]' then raise exception '6 retire'; end if;
end;
$$;
reset role;

do $$
begin
    if has_table_privilege('authenticated', 'public.rattrapage_classe', 'select')
       or has_table_privilege('authenticated', 'public.rattrapage_copie', 'insert')
       or has_function_privilege('anon', 'public.ouvrir_rattrapage(uuid)', 'execute')
       or has_function_privilege('authenticated', 'public.etapes_rattrapage_eleve(uuid, uuid)', 'execute')
       or has_function_privilege('authenticated', 'public.etapes_rattrapage_valides(uuid, jsonb)', 'execute') then
        raise exception '7 : droits incorrects.';
    end if;
end;
$$;

rollback;
