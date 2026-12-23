-- Regression 0043 : seul le professeur de la matiere modifie ses notes.
-- A executer apres 0043 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths, 5 prof de SVT, 6 eleve, 7 invite.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4300000-0000-4000-8000-00000000000' || n)::uuid, 't43-' || n || '@test.local', now(), '{}'
  from generate_series(1, 7) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4300000-0000-4000-8000-000000000001', 'd4300000-0000-4000-8000-000000000002', 'd4300000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d4300000-0000-4000-8000-000000000004', 'd4300000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4310000-0000-4000-8000-000000000001', 'Ecole T43', 'Ville', 'ceg', 'd4300000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d4310000-0000-4000-8000-000000000001', 'd4300000-0000-4000-8000-000000000002', 'd4300000-0000-4000-8000-000000000001', 'censeur'),
    ('d4310000-0000-4000-8000-000000000001', 'd4300000-0000-4000-8000-000000000003', 'd4300000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4320000-0000-4000-8000-000000000001', 'd4310000-0000-4000-8000-000000000001', '6e A', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d4330000-0000-4000-8000-000000000004', 'd4300000-0000-4000-8000-000000000004', 'd4310000-0000-4000-8000-000000000001'),
    ('d4330000-0000-4000-8000-000000000005', 'd4300000-0000-4000-8000-000000000005', 'd4310000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id)
select p.id, 'd4320000-0000-4000-8000-000000000001', p.etablissement_id from public.professeur p
 where p.etablissement_id = 'd4310000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values
    ('d4340000-0000-4000-8000-000000000001', 'A Maths T43', 'T43M'),
    ('d4340000-0000-4000-8000-000000000002', 'B SVT T43', 'T43S'),
    ('d4340000-0000-4000-8000-000000000003', 'C Anglais T43', 'T43A'),
    ('d4340000-0000-4000-8000-000000000004', 'Hors T43', 'T43H');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd4310000-0000-4000-8000-000000000001', 'd4320000-0000-4000-8000-000000000001',
       ('d4340000-0000-4000-8000-00000000000' || n)::uuid, 1 from generate_series(1, 3) n;
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin) values
    ('d4350000-0000-4000-8000-000000000001', 'd4320000-0000-4000-8000-000000000001', 'T1', '2026-09-14', '2026-12-20');
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select 'd4360000-0000-4000-8000-000000000006', e.id, 'd4310000-0000-4000-8000-000000000001', 'actif'
  from public.eleve e where e.utilisateur_id = 'd4300000-0000-4000-8000-000000000006';
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut) values
    ('d4370000-0000-4000-8000-000000000006', 'd4360000-0000-4000-8000-000000000006',
     'd4320000-0000-4000-8000-000000000001', 'd4310000-0000-4000-8000-000000000001', 'actif');
-- Ancienne note isolee de maths.
insert into public.note (id, eleve_id, inscription_id, matiere_id, valeur)
select 'd4380000-0000-4000-8000-000000000001', l.eleve_id, 'd4370000-0000-4000-8000-000000000006',
       'd4340000-0000-4000-8000-000000000001', 11
  from public.liaison_eleve_etablissement l where l.id = 'd4360000-0000-4000-8000-000000000006';
insert into public.invitation_professeur (id, etablissement_id, classe_id, email_invite, cree_par_utilisateur_id) values
    ('d4390000-0000-4000-8000-000000000001', 'd4310000-0000-4000-8000-000000000001',
     'd4320000-0000-4000-8000-000000000001', 't43-7@test.local', 'd4300000-0000-4000-8000-000000000001');

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4300000-0000-4000-8000-%s","email":"t43-%s@test.local","role":"authenticated"}',
        lpad(p::text, 12, '0'), p), true);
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
    k constant uuid := 'd4320000-0000-4000-8000-000000000001';
    maths constant uuid := 'd4340000-0000-4000-8000-000000000001';
    svt constant uuid := 'd4340000-0000-4000-8000-000000000002';
    anglais constant uuid := 'd4340000-0000-4000-8000-000000000003';
    t constant uuid := 'd4350000-0000-4000-8000-000000000001';
    p4 constant uuid := 'd4330000-0000-4000-8000-000000000004';
    p5 constant uuid := 'd4330000-0000-4000-8000-000000000005';
    i6 constant uuid := 'd4370000-0000-4000-8000-000000000006';
    inv constant uuid := 'd4390000-0000-4000-8000-000000000001';
    v uuid;
    n integer;
    r record;
begin
    -- 1 : sans matiere attribuee, un professeur de la classe ne note rien.
    perform pg_temp.compte(4);
    perform pg_temp.refus('1', format('select public.enregistrer_evaluation(%L, null, %L, %L, ''devoir'', null, ''2026-10-01'', 20)', k, maths, t), 'matiere_non_attribuee');

    -- 2 : le censeur attribue ; professeur et surveillant ne le peuvent pas.
    for n in 3..4 loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('2', format('select public.attribuer_matieres(%L, ''[]'')', k), 'attribution_reservee');
    end loop;
    perform pg_temp.compte(2);
    perform public.attribuer_matieres(k, jsonb_build_array(
        jsonb_build_object('matiere_id', maths, 'professeur_id', p4),
        jsonb_build_object('matiere_id', svt, 'professeur_id', p5)));
    perform pg_temp.refus('2 hors', format('select public.attribuer_matieres(%L, ''[{"matiere_id":"d4340000-0000-4000-8000-000000000004","professeur_id":"%s"}]'')', k, p4), 'matiere_hors_referentiel');
    perform pg_temp.refus('2 prof', format('select public.attribuer_matieres(%L, ''[{"matiere_id":"%s","professeur_id":"%s"}]'')', k, maths, k), 'professeur_hors_classe');

    -- 3 : chacun voit ce qui est a lui.
    perform pg_temp.compte(4);
    select count(*) filter (where x.a_moi) as moi, count(*) as total,
           min(x.professeur_nom) filter (where x.matiere_id = maths) as nom into r
      from public.lister_professeurs_matieres(k) x;
    if (r.moi, r.total, r.nom) is distinct from (1::bigint, 3::bigint, 'Prof TEST') then raise exception '3 : %', r; end if;

    -- 4 : le professeur de maths note les maths, pas la SVT.
    v := public.enregistrer_evaluation(k, null, maths, t, 'devoir', null, '2026-10-01', 20);
    perform public.enregistrer_notes_evaluation(v, format('[{"inscription_id":"%s","statut":"note","valeur":12}]', i6)::jsonb);
    perform public.publier_evaluation(v, true);
    perform pg_temp.refus('4', format('select public.enregistrer_evaluation(%L, null, %L, %L, ''devoir'', null, ''2026-10-01'', 20)', k, svt, t), 'matiere_non_attribuee');

    -- 5 : ni la direction ni un collegue ne touchent a ses notes ; tous les lisent.
    foreach n in array array[1, 2, 5] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('5 saisir', format('select public.enregistrer_notes_evaluation(%L, ''[{"inscription_id":"%s","statut":"note","valeur":20}]'')', v, i6), 'matiere_non_attribuee');
        perform pg_temp.refus('5 modifier', format('select public.enregistrer_evaluation(%L, %L, null, %L, ''devoir'', null, ''2026-10-01'', 20)', k, v, t), 'matiere_non_attribuee');
        perform pg_temp.refus('5 publier', format('select public.publier_evaluation(%L, false)', v), 'matiere_non_attribuee');
        perform pg_temp.refus('5 supprimer', format('select public.supprimer_evaluation(%L)', v), 'matiere_non_attribuee');
        perform pg_temp.refus('5 ancienne', 'delete from public.note where id = ''d4380000-0000-4000-8000-000000000001''', 'matiere_non_attribuee');
        if (select x.valeur from public.lister_notes_evaluation(v) x) <> 12 then raise exception '5 lecture'; end if;
    end loop;

    -- 6 : ecriture directe refusee, meme au professeur ; il retire son ancienne note.
    perform pg_temp.compte(4);
    perform pg_temp.refus('6 insert', format('insert into public.note (eleve_id, inscription_id, matiere_id, valeur) select n.eleve_id, n.inscription_id, n.matiere_id, 20 from public.note n where n.evaluation_id = %L', v), 'note_par_evaluation');
    perform pg_temp.refus('6 update', 'update public.note set valeur = 20 where id = ''d4380000-0000-4000-8000-000000000001''', 'note_par_evaluation');
    perform pg_temp.refus('6 detacher', 'update public.note set inscription_id = null where id = ''d4380000-0000-4000-8000-000000000001''', 'note_par_evaluation');
    delete from public.note x where x.id = 'd4380000-0000-4000-8000-000000000001';
    get diagnostics n = row_count;
    if n <> 1 then raise exception '6 : ancienne note gardee'; end if;

    -- 7 : invitation avec matieres ; a l'acceptation, la SVT deja prise n'est pas reprise.
    perform pg_temp.refus('7 prof', format('select public.choisir_matieres_invitation(%L, ''{}'')', inv), 'attribution_reservee');
    perform pg_temp.compte(1);
    perform pg_temp.refus('7 hors', format('select public.choisir_matieres_invitation(%L, array[%L]::uuid[])', inv, k), 'matiere_hors_referentiel');
    perform public.choisir_matieres_invitation(inv, array[svt, anglais]);
    perform pg_temp.compte(7);
    perform public.accepter_invitation_professeur(inv);
    if (select array_agg(x.matiere_id) from public.lister_professeurs_matieres(k) x where x.a_moi)
       is distinct from array[anglais] then
        raise exception '7 : attribution a l''acceptation';
    end if;

    -- 8 : retirer la matiere retire le droit.
    perform pg_temp.compte(1);
    perform public.attribuer_matieres(k, jsonb_build_array(jsonb_build_object('matiere_id', maths, 'professeur_id', null)));
    perform pg_temp.compte(4);
    perform pg_temp.refus('8', format('select public.publier_evaluation(%L, false)', v), 'matiere_non_attribuee');

    -- 9 : eleve sans acces.
    perform pg_temp.compte(6);
    perform pg_temp.refus('9', format('select * from public.lister_professeurs_matieres(%L)', k), 'classe_non_geree');
end;
$$;
reset role;

-- 10 : retire de la classe, un professeur perd ses matieres.
delete from public.professeur_classe where professeur_id = 'd4330000-0000-4000-8000-000000000005';
do $$
begin
    if exists (select 1 from public.professeur_matiere where professeur_id = 'd4330000-0000-4000-8000-000000000005') then
        raise exception '10 : matiere gardee';
    end if;
    if has_table_privilege('authenticated', 'public.professeur_matiere', 'select')
       or has_function_privilege('anon', 'public.lister_professeurs_matieres(uuid)', 'execute')
       or (select p.provolatile from pg_proc p where p.oid = 'public.lister_professeurs_matieres(uuid)'::regprocedure) <> 's' then
        raise exception '11 : droits ou volatilite';
    end if;
end;
$$;

rollback;
