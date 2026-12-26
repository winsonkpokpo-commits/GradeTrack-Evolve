-- Regression 0068 : bilan d'un eleve.
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d6800000-0000-4000-8000-00000000000' || n)::uuid, 't68-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d6800000-0000-4000-8000-000000000001', 'd6800000-0000-4000-8000-000000000002', 'd6800000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d6800000-0000-4000-8000-000000000004', 'd6800000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d6810000-0000-4000-8000-000000000001', 'Ecole T68', 'Ville', 'ceg', 'd6800000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d6810000-0000-4000-8000-000000000001', 'd6800000-0000-4000-8000-000000000002', 'd6800000-0000-4000-8000-000000000001', 'censeur'),
    ('d6810000-0000-4000-8000-000000000001', 'd6800000-0000-4000-8000-000000000003', 'd6800000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d6820000-0000-4000-8000-000000000001', 'd6810000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d6820000-0000-4000-8000-000000000002', 'd6810000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d6830000-0000-4000-8000-000000000004', 'd6800000-0000-4000-8000-000000000004', 'd6810000-0000-4000-8000-000000000001'),
    ('d6830000-0000-4000-8000-000000000005', 'd6800000-0000-4000-8000-000000000005', 'd6810000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd6820000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd6830000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd6810000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d6840000-0000-4000-8000-000000000001', 'A Maths T68', 'T68M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd6810000-0000-4000-8000-000000000001', 'd6820000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd6840000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd6820000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd6840000-0000-4000-8000-000000000001'::uuid, 'd6830000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd6830000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d6850000-0000-4000-8000-00000000000' || n)::uuid, 'd6820000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d6860000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd6810000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d6800000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d6870000-0000-4000-8000-00000000000' || n)::uuid, ('d6860000-0000-4000-8000-00000000000' || n)::uuid,
       'd6820000-0000-4000-8000-000000000001', 'd6810000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd6800000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd6800000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd6800000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d6800000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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
select ('d6880000-0000-4000-8000-00000000000' || n)::uuid, 'd6820000-0000-4000-8000-000000000001',
       'd6840000-0000-4000-8000-000000000001', 'd6850000-0000-4000-8000-000000000001', 'interrogation', 'I' || n,
       current_date - 50 + n * 10, case when n < 5 then now() end from generate_series(1, 5) n;
insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
select ('d6880000-0000-4000-8000-00000000000' || n)::uuid, i.id, 'note', case when i.k = 7 then 13 else (array[15, 14, 9, 8, 0])[n] end
  from generate_series(1, 5) n, (values (6, 'd6870000-0000-4000-8000-000000000006'::uuid), (7, 'd6870000-0000-4000-8000-000000000007'::uuid)) i (k, id);
insert into public.appel (id, classe_id, matiere_id, jour, heure_debut, heure_fin)
select ('d6890000-0000-4000-8000-00000000000' || n)::uuid, 'd6820000-0000-4000-8000-000000000001',
       'd6840000-0000-4000-8000-000000000001', current_date - 1, make_time(8 + n, 0, 0), make_time(9 + n, 0, 0) from generate_series(1, 2) n;
insert into public.appel_absence (appel_id, inscription_id, statut)
select ('d6890000-0000-4000-8000-00000000000' || n)::uuid, 'd6870000-0000-4000-8000-000000000006', 'absent' from generate_series(1, 2) n;

-- Une evaluation manquee, une note personnelle de l'eleve 6, un travail en retard, un exercice envoye.
insert into public.evaluation (id, classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, publiee_le) values
    ('d6880000-0000-4000-8000-000000000006', 'd6820000-0000-4000-8000-000000000001', 'd6840000-0000-4000-8000-000000000001',
     'd6850000-0000-4000-8000-000000000001', 'devoir', 'D', current_date, now());
insert into public.evaluation_note (evaluation_id, inscription_id, statut)
values ('d6880000-0000-4000-8000-000000000006', 'd6870000-0000-4000-8000-000000000006', 'absent');
insert into public.cahier_texte (classe_id, matiere_id, jour, travail, a_rendre_le, travail_le)
values ('d6820000-0000-4000-8000-000000000001', 'd6840000-0000-4000-8000-000000000001', current_date - 5, 'Ex. 3', current_date - 2, now());
select pg_temp.compte(4);
select public.reporter_evaluation(v) from public.evaluation v
 where v.classe_id = 'd6820000-0000-4000-8000-000000000001' and v.publiee_le is not null;
insert into public.note (eleve_id, matiere_id, valeur, coefficient, date_evaluation, type_evaluation, saisie_par_utilisateur_id)
select e.id, 'd6840000-0000-4000-8000-000000000001', 19, 1, current_date, 'devoir', e.utilisateur_id
  from public.eleve e where e.utilisateur_id = 'd6800000-0000-4000-8000-000000000006';
create table pg_temp.ids as
select e.id, right(e.utilisateur_id::text, 1)::integer as n from public.eleve e
 where e.utilisateur_id::text like 'd6800000%';
grant select on pg_temp.ids to authenticated;

set local role authenticated;
do $$
declare
    c constant uuid := 'd6820000-0000-4000-8000-000000000001';
    c2 constant uuid := 'd6820000-0000-4000-8000-000000000002';
    e6 uuid := (select i.id from pg_temp.ids i where i.n = 6);
    e7 uuid := (select i.id from pg_temp.ids i where i.n = 7);
    r jsonb; n integer;
begin
    -- 1 : la direction et les professeurs de la classe. Ni brouillon, ni note personnelle, ni case de l'eleve.
    foreach n in array array[1, 2, 3, 4, 5] loop
        perform pg_temp.compte(n);
        r := public.bilan_eleve(e6, c);
        if jsonb_array_length(r->'notes') <> 5 or (r->'notes'->0->>'valeur')::numeric <> 15
           or not (r->'notes'->4->>'absent')::boolean or r->'notes'->0->>'classe' is not null
           or (r->>'absences')::integer <> 2 or (r->>'non_justifiees')::integer <> 2 or (r->>'appels')::integer <> 2
           or (r->>'evaluations_manquees')::integer <> 1 or (r->>'travaux_en_retard')::integer <> 0
           or r->>'classe' <> '6e A' or r->>'etablissement' <> 'Ecole T68' then
            raise exception '1 : % %', n, r;
        end if;
    end loop;
    r := public.bilan_eleve(e7, c);
    if (r->>'absences')::integer <> 0 or jsonb_array_length(r->'notes') <> 4 then
        raise exception '1 : autre eleve %', r;
    end if;

    -- 2 : le parent lie voit aussi la note personnelle et le travail en retard.
    perform pg_temp.compte(8);
    r := public.bilan_eleve(e6);
    if (r->>'travaux_en_retard')::integer <> 1 or (r->>'absences')::integer <> 2
       or not exists (select 1 from jsonb_array_elements(r->'notes') x where (x->>'valeur')::numeric = 19) then
        raise exception '2 : %', r;
    end if;

    -- 3 : refus.
    perform pg_temp.refus('parent, autre enfant', format('select public.bilan_eleve(%L)', e7), 'parent_link_required');
    perform pg_temp.refus('parent, par la classe', format('select public.bilan_eleve(%L, %L)', e6, c), 'classe_non_geree');
    perform pg_temp.compte(6);
    perform pg_temp.refus('eleve', format('select public.bilan_eleve(%L, %L)', e7, c), 'classe_non_geree');
    perform pg_temp.refus('eleve sans classe', format('select public.bilan_eleve(%L)', e6), 'parent_link_required');
    perform pg_temp.compte(4);
    perform pg_temp.refus('prof, autre classe', format('select public.bilan_eleve(%L, %L)', e6, c2), 'classe_non_geree');
    perform pg_temp.refus('prof, sans classe', format('select public.bilan_eleve(%L)', e6), 'parent_link_required');
    perform pg_temp.compte(1);
    perform pg_temp.refus('eleve hors de la classe', format('select public.bilan_eleve(%L, %L)', e6, c2), 'eleve_introuvable');
end;
$$;

rollback;
