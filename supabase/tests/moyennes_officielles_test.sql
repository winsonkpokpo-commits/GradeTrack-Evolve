-- Regression 0044 : moyennes officielles, rangs et anomalies.
-- A executer apres 0044 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 surveillant, 3 autre directeur (semestres), 4 professeur, 5 a 9 eleves.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4400000-0000-4000-8000-00000000000' || n)::uuid, 't44-' || n || '@test.local', now(), '{}'
  from generate_series(1, 9) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4400000-0000-4000-8000-000000000001', 'd4400000-0000-4000-8000-000000000002', 'd4400000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur' where id = 'd4400000-0000-4000-8000-000000000004';
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id, calendrier) values
    ('d4410000-0000-4000-8000-000000000001', 'Ecole T44', 'Ville', 'ceg', 'd4400000-0000-4000-8000-000000000001', 'trimestre'),
    ('d4410000-0000-4000-8000-000000000002', 'Public T44', 'Ville', 'ceg', 'd4400000-0000-4000-8000-000000000003', 'semestre');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4410000-0000-4000-8000-000000000001', 'd4400000-0000-4000-8000-000000000002', 'd4400000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4420000-0000-4000-8000-000000000001', 'd4410000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d4420000-0000-4000-8000-000000000002', 'd4410000-0000-4000-8000-000000000002', '6e S', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4430000-0000-4000-8000-000000000001', 'd4400000-0000-4000-8000-000000000004', 'd4410000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id) values
    ('d4430000-0000-4000-8000-000000000001', 'd4420000-0000-4000-8000-000000000001', 'd4410000-0000-4000-8000-000000000001');
insert into public.matiere (id, nom, code) values
    ('d4440000-0000-4000-8000-000000000001', 'A Maths T44', 'T44M'),
    ('d4440000-0000-4000-8000-000000000002', 'B SVT T44', 'T44S');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient) values
    ('d4410000-0000-4000-8000-000000000001', 'd4420000-0000-4000-8000-000000000001', 'd4440000-0000-4000-8000-000000000001', 4),
    ('d4410000-0000-4000-8000-000000000001', 'd4420000-0000-4000-8000-000000000001', 'd4440000-0000-4000-8000-000000000002', 2),
    ('d4410000-0000-4000-8000-000000000002', 'd4420000-0000-4000-8000-000000000002', 'd4440000-0000-4000-8000-000000000001', 3);
-- T1 termine, T2 en cours, T3 a venir ; S1 et S2.
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin) values
    ('d4450000-0000-4000-8000-000000000001', 'd4420000-0000-4000-8000-000000000001', 'T1', current_date - 100, current_date - 10),
    ('d4450000-0000-4000-8000-000000000002', 'd4420000-0000-4000-8000-000000000001', 'T2', current_date - 9, current_date + 60),
    ('d4450000-0000-4000-8000-000000000003', 'd4420000-0000-4000-8000-000000000001', 'T3', current_date + 61, current_date + 150),
    ('d4450000-0000-4000-8000-000000000004', 'd4420000-0000-4000-8000-000000000002', 'S1', current_date - 100, current_date - 50),
    ('d4450000-0000-4000-8000-000000000005', 'd4420000-0000-4000-8000-000000000002', 'S2', current_date - 49, current_date);
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d4460000-0000-4000-8000-00000000000' || n)::uuid, e.id,
       ('d4410000-0000-4000-8000-00000000000' || case when n = 9 then 2 else 1 end)::uuid, 'actif'
  from generate_series(5, 9) n
  join public.eleve e on e.utilisateur_id = ('d4400000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d4470000-0000-4000-8000-00000000000' || n)::uuid, ('d4460000-0000-4000-8000-00000000000' || n)::uuid,
       ('d4420000-0000-4000-8000-00000000000' || case when n = 9 then 2 else 1 end)::uuid,
       ('d4410000-0000-4000-8000-00000000000' || case when n = 9 then 2 else 1 end)::uuid, 'actif'
  from generate_series(5, 9) n;

-- Une evaluation et ses notes : nombre, 'A' absent, 'D' dispense, null aucune saisie.
create function pg_temp.evaluer(p_t integer, p_m integer, p_type text, p_bareme numeric, p_publiee boolean, p_premier integer, variadic p_notes text[])
returns void language plpgsql as $$
declare v uuid;
begin
    insert into public.evaluation (classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, bareme, publiee_le)
    values (('d4420000-0000-4000-8000-00000000000' || case when p_t > 3 then 2 else 1 end)::uuid,
            ('d4440000-0000-4000-8000-00000000000' || p_m)::uuid, ('d4450000-0000-4000-8000-00000000000' || p_t)::uuid,
            p_type, p_type, current_date, p_bareme, case when p_publiee then now() end)
    returning id into v;
    insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
    select v, ('d4470000-0000-4000-8000-00000000000' || (p_premier + x.n - 1))::uuid,
           case x.note when 'A' then 'absent' when 'D' then 'dispense' else 'note' end,
           case when x.note not in ('A', 'D') then x.note::numeric end
      from unnest(p_notes) with ordinality x (note, n) where x.note is not null;
end;
$$;
-- T1 maths : MI 14, 10 (une dispense) et 5 (une absence) ; moyennes 34/3, 10 et 6.
select pg_temp.evaluer(1, 1, 'interrogation', 10, true, 5, '8', '5', 'A');
select pg_temp.evaluer(1, 1, 'interrogation', 20, true, 5, '12', 'D', '10');
select pg_temp.evaluer(1, 1, 'devoir', 20, true, 5, '11', '10', '6');
select pg_temp.evaluer(1, 1, 'composition', 20, true, 5, '9', '10', '7');
-- T1 SVT, deux devoirs : 40/4 = 10, 48/4 = 12, eleve 7 dispense de tout.
select pg_temp.evaluer(1, 2, 'interrogation', 20, true, 5, '10', '14', 'D');
select pg_temp.evaluer(1, 2, 'devoir', 20, true, 5, '12', '10', 'D');
select pg_temp.evaluer(1, 2, 'devoir', 20, true, 5, '8', '12', 'D');
select pg_temp.evaluer(1, 2, 'composition', 20, true, 5, '10', '12', 'D');
-- T2 maths : 10, 10, 8. SVT : un devoir publie et une interrogation en brouillon.
select pg_temp.evaluer(2, 1, 'interrogation', 20, true, 5, '10', '10', '8');
select pg_temp.evaluer(2, 1, 'devoir', 20, true, 5, '10', '10', '8');
select pg_temp.evaluer(2, 1, 'composition', 20, true, 5, '10', '10', '8');
select pg_temp.evaluer(2, 2, 'devoir', 20, true, 5, '20', '20', '20');
select pg_temp.evaluer(2, 2, 'interrogation', 20, false, 5, '20', '20', '20');
-- Semestres : 9 puis 12.
select pg_temp.evaluer(4, 1, t, 20, true, 9, '9') from unnest(array['interrogation', 'devoir', 'composition']) t;
select pg_temp.evaluer(5, 1, t, 20, true, 9, '12') from unnest(array['interrogation', 'devoir', 'composition']) t;
-- Ancienne note sans evaluation.
insert into public.note (eleve_id, inscription_id, matiere_id, trimestre_id, valeur)
select l.eleve_id, 'd4470000-0000-4000-8000-000000000005', 'd4440000-0000-4000-8000-000000000001',
       'd4450000-0000-4000-8000-000000000001', 0
  from public.liaison_eleve_etablissement l where l.id = 'd4460000-0000-4000-8000-000000000005';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4400000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;
-- « moyenne/rang/ex/etat » des eleves 5 a 8, dans l'ordre des comptes.
create function pg_temp.resume(p jsonb, p_matiere uuid default null) returns text language sql security definer as $$
    select string_agg(concat_ws('/', coalesce(round((x.o->>'moyenne')::numeric, 4)::text, '-'),
                                coalesce(x.o->>'rang', '-'), x.o->>'ex_aequo', x.o->>'etat'), ' ' order by u.email)
      from jsonb_array_elements(p->'eleves') e (o)
      join public.eleve el on el.id = (e.o->>'eleve_id')::uuid
      join public.utilisateur u on u.id = el.utilisateur_id
     cross join lateral (
        select case when p_matiere is null then e.o else (
            select m.o from jsonb_array_elements(e.o->'matieres') m (o) where (m.o->>'matiere_id')::uuid = p_matiere) end as o) x;
$$;

set local role authenticated;
do $$
declare
    e constant uuid := 'd4410000-0000-4000-8000-000000000001';
    k constant uuid := 'd4420000-0000-4000-8000-000000000001';
    maths constant uuid := 'd4440000-0000-4000-8000-000000000001';
    svt constant uuid := 'd4440000-0000-4000-8000-000000000002';
    j jsonb;
    a jsonb;
    r record;
    v text;
    n integer;
begin
    -- 1 : premier trimestre. L'eleve 8 n'a aucune saisie : ni moyenne, ni rang.
    perform pg_temp.compte(4);
    j := public.moyennes_classe(k, 1);
    v := pg_temp.resume(j, maths);
    if v <> '11.3333/1/false/complete 10.0000/2/false/complete 6.0000/3/false/complete -/-/false/incomplete' then
        raise exception '1 maths : %', v;
    end if;
    v := pg_temp.resume(j, svt);
    if v <> '10.0000/2/false/complete 12.0000/1/false/complete -/-/false/dispense -/-/false/incomplete' then
        raise exception '1 svt : %', v;
    end if;
    -- (34/3 x 4 + 10 x 2) / 6 ; (10 x 4 + 12 x 2) / 6 ; 6, sans la SVT.
    v := pg_temp.resume(j);
    if v <> '10.8889/1/false/complete 10.6667/2/false/complete 6.0000/3/false/complete -/-/false/incomplete' then
        raise exception '1 generale : %', v;
    end if;
    if j->'eleves'->0->'matieres'->0->>'interrogations' is null
       or round((j->'eleves'->0->'matieres'->0->>'interrogations')::numeric, 4) <> 14 then
        raise exception '1 interrogations : %', j->'eleves'->0;
    end if;
    a := j->'matieres'->0;
    if (round((a->>'moyenne')::numeric, 4), (a->>'nb_eleves')::integer, (a->>'nb_sous_moyenne')::integer, (a->>'min')::numeric)
       is distinct from (9.1111, 3, 1, 6) then
        raise exception '1 matiere : %', a;
    end if;
    if jsonb_array_length(j->'anomalies') <> 2 or j->'anomalies'->0->'manque' <> '[]'
       or (j->'anomalies'->0->>'eleves_sans_saisie')::integer <> 1 or (j->>'notes_isolees')::integer <> 1 then
        raise exception '1 anomalies : % %', j->'anomalies', j->'notes_isolees';
    end if;

    -- 2 : SVT sans interrogation publiee ni composition : generale provisoire, ex aequo.
    j := public.moyennes_classe(k, 2);
    v := pg_temp.resume(j);
    if v <> '10.0000/1/true/provisoire 10.0000/1/true/provisoire 8.0000/3/false/provisoire -/-/false/incomplete' then
        raise exception '2 : %', v;
    end if;
    select x.o into a from jsonb_array_elements(j->'anomalies') x (o) where (x.o->>'matiere_id')::uuid = svt;
    if a->'manque' <> '["interrogation", "composition"]' then raise exception '2 manque : %', a; end if;

    -- 3 : annee : moyenne des trimestres connus, provisoire ; T3 a venir sans anomalie.
    j := public.moyennes_classe(k);
    v := pg_temp.resume(j);
    if v <> '10.4444/1/false/provisoire 10.3333/2/false/provisoire 7.0000/3/false/provisoire -/-/false/incomplete' then
        raise exception '3 : %', v;
    end if;
    if exists (select 1 from jsonb_array_elements(j->'anomalies') x (o) where x.o->>'rang' = '3')
       or jsonb_array_length(j->'periodes') <> 3 then
        raise exception '3 anomalies : %', j->'anomalies';
    end if;

    -- 4 : semestres : (9 + 2 x 12) / 3 = 11, definitive.
    perform pg_temp.compte(3);
    v := pg_temp.resume(public.moyennes_classe('d4420000-0000-4000-8000-000000000002'));
    if v <> '11.0000/1/false/complete' then raise exception '4 : %', v; end if;

    -- 5 : tableau de bord : memes moyennes, memes seuils.
    perform pg_temp.compte(2);
    select * into r from public.tableau_bord_etablissement(e, 1) t;
    if (r.eleves_notes, r.sous_moyenne, r.moyenne, r.provisoires) is distinct from (3, 1, 9.1852, 0)
       or r.matieres_incompletes <> array['A Maths T44', 'B SVT T44'] then
        raise exception '5 T1 : %', r;
    end if;
    select * into r from public.tableau_bord_etablissement(e) t;
    if (r.eleves_notes, r.sous_moyenne, r.moyenne, r.provisoires) is distinct from (3, 1, 9.2593, 3) then
        raise exception '5 annee : %', r;
    end if;

    -- 6 : autre ecole et eleve refuses ; fonction interne fermee.
    foreach n in array array[3, 5] loop
        perform pg_temp.compte(n);
        begin
            perform public.moyennes_classe(k);
            raise exception '6 : compte % accepte', n;
        exception when sqlstate 'PT403' then null;
        end;
    end loop;
    begin
        perform * from public.moyennes_officielles(array[k]);
        raise exception '6 : fonction interne ouverte';
    exception when insufficient_privilege then null;
    end;
end;
$$;
reset role;

do $$
begin
    if has_function_privilege('anon', 'public.moyennes_classe(uuid, integer)', 'execute')
       or exists (select 1 from pg_proc p where p.oid in (
            'public.moyennes_classe(uuid, integer)'::regprocedure,
            'public.tableau_bord_etablissement(uuid, integer)'::regprocedure) and p.provolatile <> 's') then
        raise exception '7 : droits ou volatilite incorrects.';
    end if;
end;
$$;

rollback;
