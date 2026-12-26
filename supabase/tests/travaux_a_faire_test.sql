-- Regression 0066 : travaux a faire et fil complet.
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d6600000-0000-4000-8000-00000000000' || n)::uuid, 't66-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d6600000-0000-4000-8000-000000000001', 'd6600000-0000-4000-8000-000000000002', 'd6600000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d6600000-0000-4000-8000-000000000004', 'd6600000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d6610000-0000-4000-8000-000000000001', 'Ecole T66', 'Ville', 'ceg', 'd6600000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d6610000-0000-4000-8000-000000000001', 'd6600000-0000-4000-8000-000000000002', 'd6600000-0000-4000-8000-000000000001', 'censeur'),
    ('d6610000-0000-4000-8000-000000000001', 'd6600000-0000-4000-8000-000000000003', 'd6600000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d6620000-0000-4000-8000-000000000001', 'd6610000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d6620000-0000-4000-8000-000000000002', 'd6610000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d6630000-0000-4000-8000-000000000004', 'd6600000-0000-4000-8000-000000000004', 'd6610000-0000-4000-8000-000000000001'),
    ('d6630000-0000-4000-8000-000000000005', 'd6600000-0000-4000-8000-000000000005', 'd6610000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd6620000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd6630000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd6610000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d6640000-0000-4000-8000-000000000001', 'A Maths T66', 'T66M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd6610000-0000-4000-8000-000000000001', 'd6620000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd6640000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd6620000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd6640000-0000-4000-8000-000000000001'::uuid, 'd6630000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd6630000-0000-4000-8000-000000000005') x (m, p);
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d6660000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd6610000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d6600000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d6670000-0000-4000-8000-00000000000' || n)::uuid, ('d6660000-0000-4000-8000-00000000000' || n)::uuid,
       'd6620000-0000-4000-8000-000000000001', 'd6610000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd6600000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd6600000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd6600000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d6600000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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
    c constant uuid := 'd6620000-0000-4000-8000-000000000001';
    m constant uuid := 'd6640000-0000-4000-8000-000000000001';
    niveaux jsonb; v_ex uuid; v_quiz uuid; q1 text; rid uuid; r jsonb;
begin
    select jsonb_object_agg(n, jsonb_build_object('enonce', 'S', 'questions', jsonb_build_array(
        jsonb_build_object('enonce', '1 + 1 ?', 'indices', '[]'::jsonb, 'corrige', 'On ajoute.', 'reponse', '2')))) into niveaux
      from unnest(array['bases', 'consolider', 'approfondir']) n;
    perform pg_temp.compte(4);
    v_ex := public.enregistrer_exercice_classe(null, c, m, 'Additions', niveaux);
    v_quiz := public.enregistrer_quiz_classe(null, c, m, 'Fractions', '[{"enonce":"1/2 + 1/2 ?","choix":["1","2"],"bonne":1}]');
    q1 := public.lire_quiz_classe(v_quiz)->'questions'->0->>'id';

    -- 1 : un brouillon n'est pas signale.
    perform pg_temp.compte(6);
    if public.mes_travaux_a_faire() <> '{"exercices":0,"quiz":0,"rattrapages":0}' then raise exception '1 : %', public.mes_travaux_a_faire(); end if;
    if public.fil_nouveautes()->'nouveautes' <> '[]' then raise exception '1 fil'; end if;

    -- 2 : envoyes, ils sont a faire et dans le fil, qui garde le reste de 0056.
    perform pg_temp.compte(4);
    perform public.publier_exercice_classe(v_ex);
    perform public.publier_quiz_classe(v_quiz);
    perform pg_temp.compte(6);
    if public.mes_travaux_a_faire() <> '{"exercices":1,"quiz":1,"rattrapages":0}' then raise exception '2 : %', public.mes_travaux_a_faire(); end if;
    r := public.fil_nouveautes();
    if (select string_agg(n->>'type', ',' order by n->>'type') from jsonb_array_elements(r->'nouveautes') n) <> 'exercice,quiz'
       or r->>'maintenant' is null or not r ? 'lu_le' then raise exception '2 fil : %', r; end if;

    -- 3 : le parent voit l'exercice de son enfant, mais n'a rien a faire.
    perform pg_temp.compte(8);
    if public.mes_travaux_a_faire() <> '{"exercices":0,"quiz":0,"rattrapages":0}' then raise exception '3'; end if;
    if not exists (select 1 from jsonb_array_elements(public.fil_nouveautes()->'nouveautes') n where n->>'type' = 'exercice') then raise exception '3 fil'; end if;

    -- 4 : fait, il n'est plus compte ; le rattrapage apparait pour qui s'est trompe.
    perform pg_temp.compte(6);
    perform public.noter_exercice_classe(v_ex, 'bases', 'reussi');
    perform public.rendre_quiz_classe(v_quiz, format('[{"question_id":"%s","choix":2}]', q1)::jsonb);
    perform pg_temp.compte(4);
    perform public.enregistrer_rattrapage(v_quiz, jsonb_build_array(pg_temp.etape(q1)));
    perform public.publier_rattrapage(v_quiz);
    perform pg_temp.compte(6);
    if public.mes_travaux_a_faire() <> '{"exercices":0,"quiz":0,"rattrapages":1}' then raise exception '4 : %', public.mes_travaux_a_faire(); end if;
    if not exists (select 1 from jsonb_array_elements(public.fil_nouveautes()->'nouveautes') n where n->>'type' = 'rattrapage') then raise exception '4 fil'; end if;
    rid := (public.mes_rattrapages()->0->>'id')::uuid;
    perform public.rendre_rattrapage(rid, format('[{"question_id":"%s","choix":1}]', q1)::jsonb);
    if (public.mes_travaux_a_faire()->>'rattrapages')::integer <> 0 then raise exception '4 rendu'; end if;

    -- 5 : l'eleve 7 n'a pas rendu le quiz : pas de rattrapage ; le parent n'en voit pas non plus.
    perform pg_temp.compte(7);
    if public.mes_travaux_a_faire() <> '{"exercices":1,"quiz":1,"rattrapages":0}' then raise exception '5 : %', public.mes_travaux_a_faire(); end if;
    perform pg_temp.compte(8);
    if exists (select 1 from jsonb_array_elements(public.fil_nouveautes()->'nouveautes') n where n->>'type' = 'rattrapage') then raise exception '5 parent'; end if;
end;
$$;
reset role;

do $$
begin
    if has_function_privilege('anon', 'public.mes_travaux_a_faire()', 'execute')
       or has_function_privilege('anon', 'public.fil_nouveautes()', 'execute') then
        raise exception '6 : droits incorrects.';
    end if;
end;
$$;

rollback;
