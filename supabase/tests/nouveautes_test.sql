-- Regression 0047 : fil de nouveautes de l'eleve et de ses parents.
-- A executer apres 0047 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4700000-0000-4000-8000-00000000000' || n)::uuid, 't47-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4700000-0000-4000-8000-000000000001', 'd4700000-0000-4000-8000-000000000002', 'd4700000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d4700000-0000-4000-8000-000000000004', 'd4700000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4710000-0000-4000-8000-000000000001', 'Ecole T47', 'Ville', 'ceg', 'd4700000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4710000-0000-4000-8000-000000000001', 'd4700000-0000-4000-8000-000000000002', 'd4700000-0000-4000-8000-000000000001', 'censeur'),
    ('d4710000-0000-4000-8000-000000000001', 'd4700000-0000-4000-8000-000000000003', 'd4700000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4720000-0000-4000-8000-000000000001', 'd4710000-0000-4000-8000-000000000001', '6e A', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4730000-0000-4000-8000-000000000004', 'd4700000-0000-4000-8000-000000000004', 'd4710000-0000-4000-8000-000000000001'),
    ('d4730000-0000-4000-8000-000000000005', 'd4700000-0000-4000-8000-000000000005', 'd4710000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd4720000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd4730000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd4710000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d4740000-0000-4000-8000-000000000001', 'A Maths T47', 'T47M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd4710000-0000-4000-8000-000000000001', 'd4720000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd4740000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd4720000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd4740000-0000-4000-8000-000000000001'::uuid, 'd4730000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd4730000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d4750000-0000-4000-8000-00000000000' || n)::uuid, 'd4720000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4760000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd4710000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d4700000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4770000-0000-4000-8000-00000000000' || n)::uuid, ('d4760000-0000-4000-8000-00000000000' || n)::uuid,
       'd4720000-0000-4000-8000-000000000001', 'd4710000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd4700000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd4700000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd4700000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4700000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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



-- Il y a 3 h : note de l'eleve 6. Il y a 2 h : deux cours manques. Il y a 1 h : bulletin.
-- Jamais dans le fil : brouillon, note de plus de 60 jours, bulletin non publie.
insert into public.evaluation (id, classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, publiee_le)
select ('d4780000-0000-4000-8000-00000000000' || x.n)::uuid, 'd4720000-0000-4000-8000-000000000001',
       'd4740000-0000-4000-8000-000000000001', 'd4750000-0000-4000-8000-000000000001', 'devoir', x.titre, current_date, x.le
  from (values (1, 'Publie', now() - interval '3 hours'), (2, 'Brouillon', null), (3, 'Ancien', now() - interval '61 days')) x (n, titre, le);
insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
select ('d4780000-0000-4000-8000-00000000000' || n)::uuid, 'd4770000-0000-4000-8000-000000000006', 'note', 8 from generate_series(1, 3) n;
insert into public.appel (id, classe_id, matiere_id, jour, heure_debut, heure_fin)
select ('d4790000-0000-4000-8000-00000000000' || n)::uuid, 'd4720000-0000-4000-8000-000000000001',
       'd4740000-0000-4000-8000-000000000001', current_date, make_time(8 + n, 0, 0), make_time(9 + n, 0, 0) from generate_series(1, 2) n;
insert into public.appel_absence (appel_id, inscription_id, statut, created_at) values
    ('d4790000-0000-4000-8000-000000000001', 'd4770000-0000-4000-8000-000000000006', 'absent', now() - interval '2 hours'),
    ('d4790000-0000-4000-8000-000000000002', 'd4770000-0000-4000-8000-000000000006', 'retard', now() - interval '2 hours');
insert into public.bulletin_periode (trimestre_id, clos_le, publie_le) values
    ('d4750000-0000-4000-8000-000000000001', now(), now() - interval '1 hour'),
    ('d4750000-0000-4000-8000-000000000002', now(), null);
insert into public.bulletin (trimestre_id, inscription_id, eleve_id, contenu)
select ('d4750000-0000-4000-8000-00000000000' || n)::uuid, 'd4770000-0000-4000-8000-000000000006', e.id,
       '{"periode":{"nom":"T1"},"moyenne":12.5,"rang":1,"ex_aequo":false}'
  from generate_series(1, 2) n, public.eleve e where e.utilisateur_id = 'd4700000-0000-4000-8000-000000000006';
-- Le brouillon avait ete publie et corrige avant d'etre retire : sa correction ne le montre pas.
insert into public.journal_note (classe_id, evaluation_id, evaluation_libelle, inscription_id, action, created_at, avant) values
    ('d4720000-0000-4000-8000-000000000001', 'd4780000-0000-4000-8000-000000000002', 'Brouillon', 'd4770000-0000-4000-8000-000000000006', 'note', now() - interval '30 minutes', '6/20');
create function pg_temp.types() returns text language sql as $$
    select coalesce(string_agg(x.o->>'type', ',' order by x.n), '')
      from jsonb_array_elements(public.mes_nouveautes()->'nouveautes') with ordinality x (o, n);
$$;

set local role authenticated;
do $$
declare
    j jsonb;
    n integer;
begin
    -- 1 : l'eleve et son parent lisent le meme fil, du plus recent au plus ancien.
    foreach n in array array[6, 8] loop
        perform pg_temp.compte(n);
        if pg_temp.types() <> 'bulletin,absence,note' then raise exception '1 : % %', n, public.mes_nouveautes(); end if;
    end loop;
    j := public.mes_nouveautes();
    if j->>'lu_le' is not null or j->'nouveautes'->0->>'moyenne' <> '12.5' or j->'nouveautes'->0->>'periode' <> 'T1'
       or j->'nouveautes'->1->>'absences' <> '1' or j->'nouveautes'->1->>'retards' <> '1'
       or jsonb_array_length(j->'nouveautes'->1->'matieres') <> 2 or (j->'nouveautes'->1->>'justifie')::boolean
       or (j->'nouveautes'->2->>'valeur')::numeric <> 8 or (j->'nouveautes'->2->>'corrigee')::boolean
       or j->'nouveautes'->2->>'titre' <> 'Publie' then
        raise exception '1 contenu : %', j;
    end if;

    -- 2 : ni un autre eleve, ni un professeur.
    foreach n in array array[7, 4, 1] loop
        perform pg_temp.compte(n);
        if pg_temp.types() <> '' then raise exception '2 : %', n; end if;
    end loop;

    -- 3 : lecture par compte ; ni dans le futur, ni en arriere.
    perform pg_temp.compte(8);
    perform public.marquer_nouveautes_lues(now() - interval '90 minutes');
    if (public.mes_nouveautes()->>'lu_le')::timestamptz <> now() - interval '90 minutes' then raise exception '3 lu'; end if;
    perform public.marquer_nouveautes_lues(now() - interval '5 hours');
    if (public.mes_nouveautes()->>'lu_le')::timestamptz <> now() - interval '90 minutes' then raise exception '3 arriere'; end if;
    perform public.marquer_nouveautes_lues(now() + interval '1 day');
    if (public.mes_nouveautes()->>'lu_le')::timestamptz <> now() then raise exception '3 futur'; end if;
    perform pg_temp.compte(6);
    if public.mes_nouveautes()->>'lu_le' is not null then raise exception '3 autre compte'; end if;
end;
$$;
reset role;

-- 4 : une note corrigee remonte ; ce que l'ecole retire disparait.
insert into public.journal_note (classe_id, evaluation_id, evaluation_libelle, inscription_id, action, created_at, avant) values
    ('d4720000-0000-4000-8000-000000000001', 'd4780000-0000-4000-8000-000000000001', 'Publie', 'd4770000-0000-4000-8000-000000000006', 'note', now(), '6/20'),
    ('d4720000-0000-4000-8000-000000000001', 'd4780000-0000-4000-8000-000000000001', 'Publie', 'd4770000-0000-4000-8000-000000000007', 'note', now() + interval '1 hour', '6/20');
update public.bulletin_periode set publie_le = null where trimestre_id = 'd4750000-0000-4000-8000-000000000001';
select pg_temp.compte(6);
do $$
declare j jsonb := public.mes_nouveautes()->'nouveautes';
begin
    if pg_temp.types() <> 'note,absence' or not (j->0->>'corrigee')::boolean or (j->0->>'le')::timestamptz <> now() then
        raise exception '4 : %', j;
    end if;
end;
$$;

-- 5 : lien parent retire : plus rien.
update public.parent set statut = 'revoque', revoque_le = now() where utilisateur_id = 'd4700000-0000-4000-8000-000000000008';
select pg_temp.compte(8);
do $$
begin
    if pg_temp.types() <> '' then raise exception '5 : parent revoque'; end if;
    perform public.supprimer_mon_compte('SUPPRIMER');
    if exists (select 1 from public.nouveaute_lue n where n.utilisateur_id = 'd4700000-0000-4000-8000-000000000008') then
        raise exception '5 compte';
    end if;
    if has_table_privilege('authenticated', 'public.nouveaute_lue', 'select')
       or has_function_privilege('anon', 'public.mes_nouveautes()', 'execute')
       or (select p.provolatile from pg_proc p where p.oid = 'public.mes_nouveautes()'::regprocedure) <> 's' then
        raise exception '6 : droits ou volatilite incorrects.';
    end if;
end;
$$;

rollback;
