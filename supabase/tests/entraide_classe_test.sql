-- Regression 0069 : entraide de la classe.
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves de 6e A, 8 parent de 6, 9 eleve d'une autre classe.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d6900000-0000-4000-8000-00000000000' || n)::uuid, 't69-' || n || '@test.local', now(), '{}'
  from generate_series(1, 9) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d6900000-0000-4000-8000-000000000001', 'd6900000-0000-4000-8000-000000000002', 'd6900000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d6900000-0000-4000-8000-000000000004', 'd6900000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d6910000-0000-4000-8000-000000000001', 'Ecole T69', 'Ville', 'ceg', 'd6900000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d6910000-0000-4000-8000-000000000001', 'd6900000-0000-4000-8000-000000000002', 'd6900000-0000-4000-8000-000000000001', 'censeur'),
    ('d6910000-0000-4000-8000-000000000001', 'd6900000-0000-4000-8000-000000000003', 'd6900000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d6920000-0000-4000-8000-000000000001', 'd6910000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d6920000-0000-4000-8000-000000000002', 'd6910000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d6930000-0000-4000-8000-000000000004', 'd6900000-0000-4000-8000-000000000004', 'd6910000-0000-4000-8000-000000000001'),
    ('d6930000-0000-4000-8000-000000000005', 'd6900000-0000-4000-8000-000000000005', 'd6910000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd6920000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd6930000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd6910000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d6940000-0000-4000-8000-000000000001', 'A Maths T69', 'T69M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd6910000-0000-4000-8000-000000000001', 'd6920000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd6940000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd6920000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd6940000-0000-4000-8000-000000000001'::uuid, 'd6930000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd6930000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d6950000-0000-4000-8000-00000000000' || n)::uuid, 'd6920000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d6960000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd6910000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d6900000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d6970000-0000-4000-8000-00000000000' || n)::uuid, ('d6960000-0000-4000-8000-00000000000' || n)::uuid,
       'd6920000-0000-4000-8000-000000000001', 'd6910000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select 'd6960000-0000-4000-8000-000000000009', e.id, 'd6910000-0000-4000-8000-000000000001', 'actif'
  from public.eleve e where e.utilisateur_id = 'd6900000-0000-4000-8000-000000000009';
insert into public.inscription_eleve_classe (liaison_id, classe_id, etablissement_id, statut)
values ('d6960000-0000-4000-8000-000000000009', 'd6920000-0000-4000-8000-000000000002', 'd6910000-0000-4000-8000-000000000001', 'actif');
update public.utilisateur set role = 'parent' where id = 'd6900000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd6900000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd6900000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d6900000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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


do $test$
declare
    a constant uuid := 'd6920000-0000-4000-8000-000000000001';
    m constant uuid := 'd6940000-0000-4000-8000-000000000001';
    q uuid; r uuid; r2 uuid; v jsonb;
begin
    -- Demander.
    perform pg_temp.compte(6);
    v := public.lire_entraide();
    assert jsonb_array_length(v->'classes') = 1 and v->'classes'->0->'matieres'->0->>'id' = m::text
       and jsonb_array_length(v->'classes'->0->'matieres') = 1, 'classe et matieres, sans la conduite';
    q := public.demander_entraide(a, m, '  Comment simplifier 6/8 ?  ');
    perform pg_temp.refus('conduite', format('select public.demander_entraide(%L, %L, ''x'')', a, pg_temp.conduite()), 'entraide_non_autorisee');
    perform pg_temp.refus('autre classe', format('select public.demander_entraide(%L, %L, ''x'')', 'd6920000-0000-4000-8000-000000000002', m), 'entraide_non_autorisee');
    perform pg_temp.refus('vide', format('select public.demander_entraide(%L, %L, ''  '')', a, m), 'entraide_invalide');

    -- Hors de la classe : rien.
    perform pg_temp.compte(9);
    assert public.lire_entraide()->'questions' = '[]', 'une autre classe ne lit pas';
    perform pg_temp.refus('reponse dehors', format('select public.repondre_entraide(%L, ''x'')', q), 'entraide_introuvable');
    perform pg_temp.compte(8);
    perform pg_temp.refus('parent', format('select public.lire_entraide(%L)', a), 'entraide_non_autorisee');
    perform pg_temp.refus('parent repond', format('select public.repondre_entraide(%L, ''x'')', q), 'entraide_introuvable');

    -- Repondre.
    perform pg_temp.compte(7);
    assert (public.resume_entraide()->>'attendent')::int = 1, 'un camarade attend';
    r := public.repondre_entraide(q, 'Divise par 2');
    perform pg_temp.refus('reponse a une reponse', format('select public.repondre_entraide(%L, ''x'')', r), 'entraide_introuvable');
    perform pg_temp.refus('utile par un autre', format('select public.marquer_reponse_utile(%L, true)', r), 'entraide_auteur_seul');
    perform pg_temp.refus('confirmer par un eleve', format('select public.confirmer_reponse(%L, true)', r), 'entraide_professeur_seul');
    perform pg_temp.refus('retirer la question d''un autre', format('select public.retirer_entraide(%L)', q), 'entraide_non_autorisee');
    -- L'heure est figee dans une transaction : la lecture de l'auteur est reculee.
    update public.entraide_message set lu_le = now() - interval '1 hour' where id = q;
    perform pg_temp.compte(6);
    assert (public.resume_entraide()->>'nouvelles_reponses')::int = 1, 'une nouvelle reponse';
    v := public.lire_entraide()->'questions'->0;
    assert (v->'reponses'->0->>'nouvelle')::boolean and (v->>'de_moi')::boolean, 'reponse nouvelle';
    assert (public.resume_entraide()->>'nouvelles_reponses')::int = 0, 'lue';
    perform public.marquer_reponse_utile(r, true);

    -- Adultes.
    perform pg_temp.compte(5);
    v := public.lire_entraide(a);
    assert (v->>'adulte')::boolean and not (v->'questions'->0->>'peut_confirmer')::boolean, 'prof d''une autre matiere';
    perform pg_temp.refus('confirmer autre matiere', format('select public.confirmer_reponse(%L, true)', r), 'entraide_professeur_seul');
    perform pg_temp.refus('un adulte ne demande pas', format('select public.demander_entraide(%L, %L, ''x'')', a, m), 'entraide_non_autorisee');
    perform pg_temp.compte(4);
    perform public.confirmer_reponse(r, true);
    r2 := public.repondre_entraide(q, 'Bravo');
    v := public.lire_entraide(a)->'questions'->0->'reponses';
    assert jsonb_path_exists(v, '$[*] ? (@.utile == true && @.confirmee == true && @.du_personnel == false)')
       and jsonb_path_exists(v, '$[*] ? (@.du_personnel == true)'), 'utile, confirmee, professeur';

    -- Signaler : masque aux eleves aussitot, sauf a l'auteur.
    perform pg_temp.compte(6);
    perform public.signaler_entraide(r);
    assert jsonb_array_length(public.lire_entraide()->'questions'->0->'reponses') = 1, 'masquee';
    perform pg_temp.compte(7);
    assert jsonb_path_exists(public.lire_entraide(), '$.questions[*].reponses[*] ? (@.etat == "verification")'), 'l''auteur sait';
    perform pg_temp.refus('decider pour soi', format('select public.garder_entraide(%L)', r), 'entraide_non_autorisee');
    perform pg_temp.refus('signaler son message', format('select public.signaler_entraide(%L)', r), 'entraide_introuvable');
    perform pg_temp.compte(4);
    assert (public.resume_entraide()->'a_verifier'->>a::text)::int = 1, 'a verifier';
    perform public.garder_entraide(r);
    perform pg_temp.compte(6);
    perform public.signaler_entraide(r);
    assert jsonb_array_length(public.lire_entraide()->'questions'->0->'reponses') = 2, 'gardee : plus masquee';
    -- Un professeur signale : la direction decide, pas lui.
    perform public.signaler_entraide(r2);
    perform pg_temp.compte(4);
    perform pg_temp.refus('prof juge et partie', format('select public.garder_entraide(%L)', r2), 'entraide_non_autorisee');
    perform pg_temp.compte(1);
    perform public.retirer_entraide(r2);
    assert jsonb_path_exists(public.lire_entraide(a), '$.questions[*].reponses[*] ? (@.etat == "retire")'), 'les adultes gardent la trace';

    -- Question retiree : tout le fil disparait pour les autres.
    perform pg_temp.compte(6);
    perform public.retirer_entraide(q);
    perform pg_temp.refus('repondre a une question retiree', format('select public.repondre_entraide(%L, ''x'')', q), 'entraide_introuvable');
    perform pg_temp.compte(7);
    assert public.lire_entraide()->'questions' = '[]', 'question retiree';

    -- Limite : 5 questions par jour (une deja posee).
    perform pg_temp.compte(6);
    for i in 1..4 loop perform public.demander_entraide(a, m, 'Question ' || i); end loop;
    perform pg_temp.refus('limite', format('select public.demander_entraide(%L, %L, ''x'')', a, m), 'entraide_questions_limite');

    -- Annee close : lecture seule.
    update public.classe set annee_close = true where id = a;
    perform pg_temp.refus('annee close', format('select public.demander_entraide(%L, %L, ''x'')', a, m), 'annee_close');
    -- Aucun acces direct.
    assert not has_table_privilege('authenticated', 'public.entraide_message', 'select')
       and not has_function_privilege('authenticated', 'public.ecrire_entraide(uuid, uuid, uuid, text, boolean)', 'execute')
       and not has_function_privilege('anon', 'public.lire_entraide(uuid)', 'execute'), 'privileges';
end
$test$;

rollback;
