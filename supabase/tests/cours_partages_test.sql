-- Regression 0056 : cours partages, prepares une fois, copies dans le carnet de l'eleve.
-- A executer apres 0056 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d5600000-0000-4000-8000-00000000000' || n)::uuid, 't56-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d5600000-0000-4000-8000-000000000001', 'd5600000-0000-4000-8000-000000000002', 'd5600000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d5600000-0000-4000-8000-000000000004', 'd5600000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d5610000-0000-4000-8000-000000000001', 'Ecole T56', 'Ville', 'ceg', 'd5600000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d5610000-0000-4000-8000-000000000001', 'd5600000-0000-4000-8000-000000000002', 'd5600000-0000-4000-8000-000000000001', 'censeur'),
    ('d5610000-0000-4000-8000-000000000001', 'd5600000-0000-4000-8000-000000000003', 'd5600000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d5620000-0000-4000-8000-000000000001', 'd5610000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d5620000-0000-4000-8000-000000000002', 'd5610000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d5630000-0000-4000-8000-000000000004', 'd5600000-0000-4000-8000-000000000004', 'd5610000-0000-4000-8000-000000000001'),
    ('d5630000-0000-4000-8000-000000000005', 'd5600000-0000-4000-8000-000000000005', 'd5610000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd5620000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd5630000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd5610000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d5640000-0000-4000-8000-000000000001', 'A Maths T56', 'T56M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd5610000-0000-4000-8000-000000000001', 'd5620000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd5640000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd5620000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd5640000-0000-4000-8000-000000000001'::uuid, 'd5630000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd5630000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d5650000-0000-4000-8000-00000000000' || n)::uuid, 'd5620000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d5660000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd5610000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d5600000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d5670000-0000-4000-8000-00000000000' || n)::uuid, ('d5660000-0000-4000-8000-00000000000' || n)::uuid,
       'd5620000-0000-4000-8000-000000000001', 'd5610000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd5600000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd5600000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd5600000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d5600000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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
    cl constant uuid := 'd5620000-0000-4000-8000-000000000001';
    ma constant uuid := 'd5640000-0000-4000-8000-000000000001';
    cours constant jsonb := '{"resume": "Resume", "points": [{"texte": "Point", "passage": 2}, {"texte": "Libre", "passage": null}],
        "termes": [{"terme": "Mot", "definition": "Sens", "passage": 1}], "questions": ["Pourquoi ?"],
        "fiches": [{"recto": "R1", "verso": "V1", "passage": 1}, {"recto": "R2", "verso": "V2", "passage": null}],
        "quiz": [{"type": "qcm", "enonce": "Q1", "choix": ["a", "b"], "reponses_acceptees": ["b"], "explication": null, "passage": 2},
                 {"type": "vrai_faux", "enonce": "Q2", "choix": [], "reponses_acceptees": ["vrai"], "explication": "e", "passage": null}]}';
    d uuid; l uuid; k uuid; r jsonb; n integer;
begin
    perform pg_temp.compte(4);
    d := public.ajouter_document_classe(cl, ma, 'Lecon', null, 'Texte du cours');
    l := public.ajouter_document_classe(cl, ma, 'Lien', 'https://a.b', null);
    perform pg_temp.refus('1 non prepare', format('select public.publier_cours_classe(%L)', d), 'cours_non_prepare');
    perform pg_temp.refus('1 correction', format('select public.enregistrer_cours_classe(%L, %L, null)', d, cours), 'cours_non_prepare');
    perform pg_temp.refus('1 lien', format('select public.enregistrer_cours_classe(%L, %L, array[''x''])', l, cours), 'cours_sans_texte');
    perform pg_temp.refus('1 invalide', format('select public.enregistrer_cours_classe(%L, %L, array[''x''])', d, cours - 'fiches'), 'cours_invalide');
    perform public.enregistrer_cours_classe(d, cours, array['Passage un', 'Passage deux']);

    -- 2 : seul le professeur de la matiere ecrit ; la direction lit ; la famille ne lit pas le brouillon.
    foreach n in array array[1, 2, 3, 5, 6, 8] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('2 ecrire ' || n, format('select public.enregistrer_cours_classe(%L, %L, null)', d, cours), 'cahier_non_autorise');
        perform pg_temp.refus('2 publier ' || n, format('select public.publier_cours_classe(%L)', d), 'cahier_non_autorise');
    end loop;
    perform pg_temp.compte(1);
    r := public.lire_cours_classe(d);
    if (r->>'modifiable')::boolean or r->'cours'->>'resume' <> 'Resume' then raise exception '2 : %', r; end if;
    perform pg_temp.refus('2 direction', format('select public.recuperer_cours_classe(%L)', d), 'document_introuvable');
    perform pg_temp.compte(6);
    perform pg_temp.refus('2 lire', format('select public.lire_cours_classe(%L)', d), 'document_introuvable');
    perform pg_temp.refus('2 brouillon', format('select public.recuperer_cours_classe(%L)', d), 'document_introuvable');
    select x into r from jsonb_array_elements(public.mon_cahier()->'documents') x where x->>'id' = d::text;
    if r->'cours' <> 'null' then raise exception '2 cahier : %', r; end if;

    -- 3 : envoye, l'eleve le copie d'un geste, une seule fois, sans quota.
    perform pg_temp.compte(4);
    perform public.publier_cours_classe(d);
    perform pg_temp.compte(6);
    k := public.recuperer_cours_classe(d);
    if public.recuperer_cours_classe(d) <> k then raise exception '3 : deux carnets'; end if;
    if (select count(*) from public.carnet_source s where s.carnet_id = k) <> 1
       or (select titre from public.carnet where id = k) <> 'A Maths T56'
       or (select count(*) from public.fiche f where f.carnet_id = k and f.origine = 'ia') <> 2
       or (select count(*) from public.question_quiz q where q.carnet_id = k) <> 2
       or (select count(*) from public.usage_ia) <> 0 then raise exception '3 : copie incomplete'; end if;
    if (select p.texte from public.carnet_guide g join public.carnet_passage p on p.id = (g.points->0->>'passage_id')::uuid) <> 'Passage deux'
       or (select g.points->1->'passage_id' from public.carnet_guide g) <> 'null'
       or (select p.texte from public.fiche f join public.carnet_passage p on p.id = f.passage_id where f.recto = 'R1') <> 'Passage un' then
        raise exception '3 : passages mal relies'; end if;
    select x into r from jsonb_array_elements(public.mon_cahier()->'documents') x where x->>'id' = d::text;
    if r->'cours'->>'carnet_id' <> k::text or (r->'cours'->>'nb_fiches')::integer <> 2 then raise exception '3 cahier : %', r; end if;
    if not exists (select 1 from jsonb_array_elements(public.mes_nouveautes()->'nouveautes') x
                    where x->>'type' = 'cours' and x->>'titre' = 'Lecon') then raise exception '3 : absent du fil'; end if;

    -- 4 : source supprimee puis reprise, les fiches ne sont pas doublees.
    delete from public.carnet_source s where s.carnet_id = k;
    if public.recuperer_cours_classe(d) <> k then raise exception '4 : autre carnet'; end if;
    if (select count(*) from public.fiche f where f.carnet_id = k) <> 2
       or (select count(*) from public.question_quiz q where q.carnet_id = k) <> 2
       or (select count(*) from public.carnet_guide) <> 1 then raise exception '4 : reprise'; end if;

    -- 5 : le parent voit le cours, jamais le carnet.
    perform pg_temp.compte(8);
    r := public.mon_cahier((select p.eleve_id from public.parent p where p.utilisateur_id = 'd5600000-0000-4000-8000-000000000008'));
    select x into r from jsonb_array_elements(r->'documents') x where x->>'id' = d::text;
    if r->'cours'->'carnet_id' <> 'null' or (r->'cours'->>'nb_points')::integer <> 2 then raise exception '5 : %', r; end if;

    -- 6 : une correction reste publiee ; une nouvelle preparation est a relire.
    perform pg_temp.compte(4);
    perform public.enregistrer_cours_classe(d, cours || '{"resume": "Corrige"}', null);
    select x into r from jsonb_array_elements(public.lire_cahier(cl)->'documents') x where x->>'id' = d::text;
    if r->'cours'->'publie_le' = 'null' or (r->'cours'->>'nb_eleves')::integer <> 1 then raise exception '6 : %', r; end if;
    perform public.enregistrer_cours_classe(d, cours, array['x']);
    if public.lire_cours_classe(d)->'publie_le' <> 'null' then raise exception '6 : publie sans relecture'; end if;

    -- 7 : document retire, l'eleve garde sa copie.
    perform public.supprimer_document_classe(d);
    perform pg_temp.compte(6);
    if (select count(*) from public.carnet_source s where s.carnet_id = k) <> 1 then raise exception '7 : copie perdue'; end if;
end;
$$;

-- 8 : aucune table lisible directement.
do $$
begin
    if has_table_privilege('authenticated', 'public.cours_classe', 'select')
       or has_table_privilege('authenticated', 'public.cours_recupere', 'select')
       or has_function_privilege('anon', 'public.recuperer_cours_classe(uuid)', 'execute') then
        raise exception '8 : droits trop larges';
    end if;
end;
$$;
rollback;
