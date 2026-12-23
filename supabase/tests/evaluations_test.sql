-- Regression 0042 : evaluations, saisie, publication et journal.
-- A executer apres 0043 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 surveillant, 3 autre directeur, 4 professeur, 5 et 6 eleves, 7 parti.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4200000-0000-4000-8000-00000000000' || n)::uuid, 't42-' || n || '@test.local', now(), '{}'
  from generate_series(1, 7) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4200000-0000-4000-8000-000000000001', 'd4200000-0000-4000-8000-000000000002', 'd4200000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id = 'd4200000-0000-4000-8000-000000000004';
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4210000-0000-4000-8000-000000000001', 'Ecole T42', 'Ville', 'ceg', 'd4200000-0000-4000-8000-000000000001'),
    ('d4210000-0000-4000-8000-000000000002', 'Autre T42', 'Ville', 'ceg', 'd4200000-0000-4000-8000-000000000003');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4210000-0000-4000-8000-000000000001', 'd4200000-0000-4000-8000-000000000002', 'd4200000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4220000-0000-4000-8000-000000000001', 'd4210000-0000-4000-8000-000000000001', '6e A', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4230000-0000-4000-8000-000000000001', 'd4200000-0000-4000-8000-000000000004', 'd4210000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id) values
    ('d4230000-0000-4000-8000-000000000001', 'd4220000-0000-4000-8000-000000000001', 'd4210000-0000-4000-8000-000000000001');
insert into public.matiere (id, nom, code) values
    ('d4240000-0000-4000-8000-000000000001', 'Maths T42', 'T42M'),
    ('d4240000-0000-4000-8000-000000000002', 'Hors T42', 'T42H');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient) values
    ('d4210000-0000-4000-8000-000000000001', 'd4220000-0000-4000-8000-000000000001', 'd4240000-0000-4000-8000-000000000001', 2);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id) values
    ('d4220000-0000-4000-8000-000000000001', 'd4240000-0000-4000-8000-000000000001', 'd4230000-0000-4000-8000-000000000001');
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin) values
    ('d4250000-0000-4000-8000-000000000001', 'd4220000-0000-4000-8000-000000000001', 'T1', '2026-09-14', '2026-12-20');
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4260000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd4210000-0000-4000-8000-000000000001', 'actif'
  from generate_series(5, 7) n
  join public.eleve e on e.utilisateur_id = ('d4200000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4270000-0000-4000-8000-00000000000' || n)::uuid, ('d4260000-0000-4000-8000-00000000000' || n)::uuid,
       'd4220000-0000-4000-8000-000000000001', 'd4210000-0000-4000-8000-000000000001', 'actif'
  from generate_series(5, 7) n;
update public.liaison_eleve_etablissement set statut = 'inactif', date_fin = current_date
 where id = 'd4260000-0000-4000-8000-000000000007';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4200000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;
-- Execute p_sql et exige le refus attendu.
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
    c constant text := '''d4220000-0000-4000-8000-000000000001''';
    k constant uuid := 'd4220000-0000-4000-8000-000000000001';
    m constant uuid := 'd4240000-0000-4000-8000-000000000001';
    t constant uuid := 'd4250000-0000-4000-8000-000000000001';
    i5 constant uuid := 'd4270000-0000-4000-8000-000000000005';
    i6 constant uuid := 'd4270000-0000-4000-8000-000000000006';
    i7 constant uuid := 'd4270000-0000-4000-8000-000000000007';
    v uuid;
    w uuid;
    r record;
    n integer;
begin
    -- 1 : creation par le professeur, titres numerotes, regles du formulaire.
    perform pg_temp.compte(4);
    v := public.enregistrer_evaluation(k, null, m, t, 'interrogation', ' ', '2026-10-01', 10);
    w := public.enregistrer_evaluation(k, null, m, t, 'composition', null, '2026-12-10', 20);
    select * into r from public.lister_evaluations(k) x where x.id = v;
    if (r.titre, r.bareme, r.effectif, r.saisies, r.publiee_le) is distinct from ('Interrogation 1', 10, 2, 0, null) then
        raise exception '1 : %', r;
    end if;
    perform pg_temp.refus('1 composition', format('select public.enregistrer_evaluation(%L, null, %L, %L, ''composition'', null, ''2026-12-11'', 20)', k, m, t), 'composition_existante');
    perform pg_temp.refus('1 matiere', format('select public.enregistrer_evaluation(%L, null, ''d4240000-0000-4000-8000-000000000002'', %L, ''devoir'', null, ''2026-12-11'', 20)', k, t), 'matiere_hors_referentiel');
    perform pg_temp.refus('1 periode', format('select public.enregistrer_evaluation(%L, null, %L, %L, ''devoir'', null, ''2026-12-11'', 20)', k, m, k), 'periode_invalide');
    perform pg_temp.refus('1 bareme', format('select public.enregistrer_evaluation(%L, null, %L, %L, ''devoir'', null, ''2026-12-11'', 0)', k, m, t), 'evaluation_invalide');

    -- 2 : brouillon, invisible dans les notes et sans trace.
    n := public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"note","valeur":7.5}]', i5)::jsonb);
    if n <> 1 or exists (select 1 from public.note x where x.evaluation_id = v)
       or exists (select 1 from public.lister_journal_notes(k)) then
        raise exception '2 : brouillon visible';
    end if;
    perform pg_temp.refus('2 trop grand', format('select public.enregistrer_notes_evaluation(%L, ''[{"inscription_id":"%s","statut":"note","valeur":11}]'')', v, i5), 'note_invalide');
    perform pg_temp.refus('2 sans valeur', format('select public.enregistrer_notes_evaluation(%L, ''[{"inscription_id":"%s","statut":"note"}]'')', v, i5), 'note_invalide');
    perform pg_temp.refus('2 absent note', format('select public.enregistrer_notes_evaluation(%L, ''[{"inscription_id":"%s","statut":"absent","valeur":3}]'')', v, i5), 'note_invalide');
    perform pg_temp.refus('2 parti', format('select public.enregistrer_notes_evaluation(%L, ''[{"inscription_id":"%s","statut":"absent"}]'')', v, i7), 'eleve_hors_classe');
    perform pg_temp.refus('2 bareme', format('select public.enregistrer_evaluation(%L, %L, null, %L, ''interrogation'', null, ''2026-10-01'', 5)', k, v, t), 'bareme_trop_petit');

    -- 3 : publication refusee si incomplete ; sinon notes sur 20, absent a 0.
    perform pg_temp.refus('3 incomplet', format('select public.publier_evaluation(%L, true)', v), 'saisie_incomplete');
    perform public.publier_evaluation(v, true, true);
    select count(*), sum(x.valeur) into r from public.note x where x.evaluation_id = v;
    if (r.count, r.sum) is distinct from (2::bigint, 15.00) then raise exception '3 : %', r; end if;
    if not exists (select 1 from public.note x where x.evaluation_id = v and x.inscription_id = i6
                      and x.valeur = 0 and x.commentaire like '%absent%') then
        raise exception '3 : absence non signalee';
    end if;

    -- 4 : note publiee : modifiable avec trace, jamais effacee ni touchee en direct.
    perform public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"note","valeur":8}]', i5)::jsonb);
    perform public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"note","valeur":8}]', i5)::jsonb);
    select count(*) as nb, min(j.avant) as avant, min(j.apres) as apres, min(j.auteur) as auteur into r
      from public.lister_journal_notes(k) j where j.action = 'note';
    if (r.nb, r.avant, r.apres, r.auteur) is distinct from (1::bigint, '7,5/10', '8/10', 'Prof TEST') then
        raise exception '4 journal : %', r;
    end if;
    if (select x.valeur from public.note x where x.evaluation_id = v and x.inscription_id = i5) <> 16 then
        raise exception '4 : note non reportee';
    end if;
    perform pg_temp.refus('4 vide', format('select public.enregistrer_notes_evaluation(%L, ''[{"inscription_id":"%s"}]'')', v, i5), 'note_publiee_vide');
    perform pg_temp.refus('4 update direct', format('update public.note set valeur = 20 where evaluation_id = %L', v), 'note_d_evaluation');
    perform pg_temp.refus('4 delete direct', format('delete from public.note where evaluation_id = %L', v), 'note_d_evaluation');
    perform pg_temp.refus('4 insert direct', format(
        'insert into public.note (eleve_id, inscription_id, matiere_id, valeur, evaluation_id) select eleve_id, %L, matiere_id, 20, %L from public.note where evaluation_id = %L limit 1', i5, w, v), 'note_d_evaluation');

    -- 5 : bareme change apres publication : notes recalculees et trace.
    perform public.enregistrer_evaluation(k, v, null, t, 'interrogation', 'Fractions', '2026-10-01', 20);
    if (select x.valeur from public.note x where x.evaluation_id = v and x.inscription_id = i5) <> 8
       or not exists (select 1 from public.lister_journal_notes(k) j where j.action = 'modification') then
        raise exception '5 : bareme non reporte';
    end if;

    -- 6 : dispense : plus de note dans la moyenne.
    perform public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"dispense"}]', i6)::jsonb);
    select count(*) into n from public.note x where x.evaluation_id = v;
    if n <> 1 then raise exception '6 : % notes', n; end if;

    -- 7 : l'eleve voit sa note publiee, pas l'evaluation ni la classe.
    perform pg_temp.compte(5);
    select count(*) into n from public.note x where x.evaluation_id = v;
    if n <> 1 then raise exception '7 : % notes', n; end if;
    perform pg_temp.refus('7 liste', format('select * from public.lister_evaluations(%L)', k), 'classe_non_geree');
    perform pg_temp.refus('7 notes', format('select * from public.lister_notes_evaluation(%L)', v), 'evaluation_introuvable');
    perform pg_temp.refus('7 journal', format('select * from public.lister_journal_notes(%L)', k), 'classe_non_geree');
    perform pg_temp.refus('7 saisie', format('select public.enregistrer_notes_evaluation(%L, ''[]'')', v), 'classe_non_geree');

    -- 8 : autre ecole et surveillant : aucune ecriture.
    for n in 2..3 loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('8 creer', format('select public.enregistrer_evaluation(%L, null, %L, %L, ''devoir'', null, ''2026-12-11'', 20)', k, m, t), 'classe_non_geree');
        perform pg_temp.refus('8 saisir', format('select public.enregistrer_notes_evaluation(%L, ''[]'')', v), 'classe_non_geree');
        perform pg_temp.refus('8 publier', format('select public.publier_evaluation(%L, false)', v), 'classe_non_geree');
        perform pg_temp.refus('8 supprimer', format('select public.supprimer_evaluation(%L)', v), 'classe_non_geree');
    end loop;

    -- 9 : retrait puis correction : les notes disparaissent, la trace continue.
    perform pg_temp.compte(4);
    perform public.publier_evaluation(v, false);
    perform public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"note","valeur":9}]', i5)::jsonb);
    select count(*) into n from public.lister_journal_notes(k) j where j.action = 'note';
    if n <> 3 or exists (select 1 from public.note x where x.evaluation_id = v) then
        raise exception '9 : % traces', n;
    end if;
    perform public.publier_evaluation(v, true);

    -- 10 : suppression : notes retirees, valeurs conservees au journal.
    perform public.supprimer_evaluation(v);
    if exists (select 1 from public.note x where x.evaluation_id = v)
       or not exists (select 1 from public.lister_journal_notes(k) j
                       where j.action = 'suppression' and j.avant = '9/20') then
        raise exception '10 : suppression sans trace';
    end if;
    perform public.enregistrer_notes_evaluation(w, format('[{"inscription_id":"%s","statut":"absent"}]', i5)::jsonb);
end;
$$;
reset role;

-- 11 : annee close : lecture seule. 12 : supprimer un eleve emporte ses saisies.
update public.classe set annee_close = true where id = 'd4220000-0000-4000-8000-000000000001';
select pg_temp.compte(1);
set local role authenticated;
do $$
declare w uuid;
begin
    select x.id into w from public.lister_evaluations('d4220000-0000-4000-8000-000000000001') x;
    if w is null then raise exception '11 : lecture perdue'; end if;
    perform pg_temp.refus('11', format('select public.publier_evaluation(%L, true, true)', w), 'annee_close');
end;
$$;
reset role;
delete from public.inscription_eleve_classe where id = 'd4270000-0000-4000-8000-000000000005';

do $$
declare
    f regprocedure;
begin
    if exists (select 1 from public.evaluation_note en where en.inscription_id = 'd4270000-0000-4000-8000-000000000005')
       or exists (select 1 from public.journal_note j where j.inscription_id = 'd4270000-0000-4000-8000-000000000005') then
        raise exception '12 : saisies restantes';
    end if;
    -- 13 : tables fermees, lectures STABLE (surveillant general).
    if has_table_privilege('authenticated', 'public.evaluation', 'select')
       or has_table_privilege('authenticated', 'public.evaluation_note', 'select')
       or has_table_privilege('authenticated', 'public.journal_note', 'select') then
        raise exception '13 : table ouverte';
    end if;
    foreach f in array array['public.lister_evaluations(uuid)', 'public.lister_notes_evaluation(uuid)',
                             'public.lister_journal_notes(uuid)']::regprocedure[] loop
        if (select p.provolatile from pg_proc p where p.oid = f) <> 's'
           or has_function_privilege('anon', f, 'execute') then
            raise exception '13 : %', f;
        end if;
    end loop;
    if has_function_privilege('authenticated', 'public.reporter_evaluation(public.evaluation)', 'execute')
       or has_function_privilege('authenticated', 'public.eleves_de_classe(uuid)', 'execute') then
        raise exception '13 : fonction interne ouverte';
    end if;
end;
$$;

rollback;
