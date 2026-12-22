-- Regression 0037 : code de classe, demandes d'entree, professeur principal.
-- A executer apres 0037 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

--  01 admin A, 02 professeur P (principal), 03 professeur Q (non principal),
--  04 eleve S, 05 eleve O, 06 admin X d'une autre ecole, 07 eleve non verifie.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d3700000-0000-4000-8000-000000000001', 't37-a@test.local', now(), '{}'),
    ('d3700000-0000-4000-8000-000000000002', 't37-p@test.local', now(), '{}'),
    ('d3700000-0000-4000-8000-000000000003', 't37-q@test.local', now(), '{}'),
    ('d3700000-0000-4000-8000-000000000004', 't37-s@test.local', now(), '{}'),
    ('d3700000-0000-4000-8000-000000000005', 't37-o@test.local', now(), '{}'),
    ('d3700000-0000-4000-8000-000000000006', 't37-x@test.local', now(), '{}'),
    ('d3700000-0000-4000-8000-000000000007', 't37-n@test.local', null, '{}');
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d3700000-0000-4000-8000-000000000001', 'd3700000-0000-4000-8000-000000000006');
update public.utilisateur set role = 'professeur'
 where id in ('d3700000-0000-4000-8000-000000000002', 'd3700000-0000-4000-8000-000000000003');

insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d3710000-0000-4000-8000-000000000001', 'Ecole T37', 'Ville', 'ceg', 'd3700000-0000-4000-8000-000000000001'),
    ('d3710000-0000-4000-8000-000000000002', 'Autre T37', 'Ville', 'ceg', 'd3700000-0000-4000-8000-000000000006');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id) values
    ('d3710000-0000-4000-8000-000000000001', 'd3700000-0000-4000-8000-000000000001', 'd3700000-0000-4000-8000-000000000001'),
    ('d3710000-0000-4000-8000-000000000002', 'd3700000-0000-4000-8000-000000000006', 'd3700000-0000-4000-8000-000000000006');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d3720000-0000-4000-8000-000000000001', 'd3710000-0000-4000-8000-000000000001', '2nde C', '2nde');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d3730000-0000-4000-8000-000000000002', 'd3700000-0000-4000-8000-000000000002', 'd3710000-0000-4000-8000-000000000001'),
    ('d3730000-0000-4000-8000-000000000003', 'd3700000-0000-4000-8000-000000000003', 'd3710000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id) values
    ('d3730000-0000-4000-8000-000000000002', 'd3720000-0000-4000-8000-000000000001', 'd3710000-0000-4000-8000-000000000001'),
    ('d3730000-0000-4000-8000-000000000003', 'd3720000-0000-4000-8000-000000000001', 'd3710000-0000-4000-8000-000000000001');

-- Execute p_sql sous le compte n° p_compte et rend le SQLSTATE (ou 'ok').
create function pg_temp.essai(p_compte integer, p_sql text) returns text
language plpgsql as $$
begin
    perform set_config('request.jwt.claims', format(
        '{"sub":"d3700000-0000-4000-8000-%s","role":"authenticated"}',
        lpad(p_compte::text, 12, '0')), true);
    execute p_sql;
    return 'ok';
exception when others then
    return sqlstate;
end;
$$;
create function pg_temp.attendre(p_etape text, p_compte integer, p_sql text, p_attendu text)
returns void language plpgsql as $$
declare v_obtenu text := pg_temp.essai(p_compte, p_sql);
begin
    if v_obtenu <> p_attendu then
        raise exception '% : attendu %, obtenu %.', p_etape, p_attendu, v_obtenu;
    end if;
end;
$$;

set local role authenticated;

do $$
declare
    c constant text := '''d3720000-0000-4000-8000-000000000001''';
    v_code text;
    v_ancien text;
    v_demande uuid;
    v_nombre integer;
begin
    -- 1 : professeur principal, designe par l'admin de l'ecole seulement.
    perform pg_temp.attendre('1 prof', 2, format('select public.designer_professeur_principal(%s, ''d3730000-0000-4000-8000-000000000002'')', c), 'PT403');
    perform pg_temp.attendre('1 autre admin', 6, format('select public.designer_professeur_principal(%s, ''d3730000-0000-4000-8000-000000000002'')', c), 'PT403');
    perform pg_temp.attendre('1 inconnu', 1, format('select public.designer_professeur_principal(%s, gen_random_uuid())', c), 'PT422');
    perform pg_temp.attendre('1 Q', 1, format('select public.designer_professeur_principal(%s, ''d3730000-0000-4000-8000-000000000003'')', c), 'ok');
    perform pg_temp.attendre('1 P', 1, format('select public.designer_professeur_principal(%s, ''d3730000-0000-4000-8000-000000000002'')', c), 'ok');
    select count(*) into v_nombre
      from public.lister_professeurs_classe('d3720000-0000-4000-8000-000000000001') l
     where l.est_principal and l.professeur_id = 'd3730000-0000-4000-8000-000000000002';
    if v_nombre <> 1 then raise exception '1 : P devrait etre le principal.'; end if;

    -- 2 : seuls l'admin et le principal creent le code.
    perform pg_temp.attendre('2 Q', 3, format('select public.renouveler_code_classe(%s)', c), 'PT403');
    perform pg_temp.attendre('2 eleve', 4, format('select public.renouveler_code_classe(%s)', c), 'PT403');
    perform pg_temp.attendre('2 autre admin', 6, format('select public.lire_code_classe(%s)', c), 'PT403');
    perform pg_temp.attendre('2 A', 1, format('select public.renouveler_code_classe(%s)', c), 'ok');
    select l.code into v_ancien from public.lire_code_classe('d3720000-0000-4000-8000-000000000001') l;
    perform pg_temp.attendre('2 P', 2, format('select public.renouveler_code_classe(%s)', c), 'ok');
    select l.code into v_code from public.lire_code_classe('d3720000-0000-4000-8000-000000000001') l;
    if v_code = v_ancien or v_code !~ '^[A-HJ-NP-Z2-9]{8}$' then
        raise exception '2 : code renouvele incorrect.';
    end if;

    -- 3 : demande de l'eleve ; l'ancien code est ferme, la casse et le tiret toleres.
    perform pg_temp.attendre('3 ancien code', 4, format('select public.demander_entree_classe(%L)', v_ancien), 'PT404');
    perform pg_temp.attendre('3 professeur', 2, format('select public.demander_entree_classe(%L)', v_code), 'PT403');
    perform pg_temp.attendre('3 non verifie', 7, format('select public.demander_entree_classe(%L)', v_code), 'PT403');
    perform pg_temp.attendre('3 apercu', 4, format('select * from public.apercu_code_classe(%L)', lower(v_code)), 'ok');
    perform pg_temp.attendre('3 S', 4, format('select public.demander_entree_classe(%L)', lower(left(v_code, 4)) || '-' || right(v_code, 4)), 'ok');
    perform pg_temp.attendre('3 doublon', 4, format('select public.demander_entree_classe(%L)', v_code), 'PT409');
    select m.id into v_demande from public.lister_mes_demandes_classe() m;

    -- 4 : aucun acces avant validation ; seuls l'admin et le principal decident.
    perform pg_temp.attendre('4 prof', 2, 'select 1', 'ok');
    if exists (select 1 from public.lister_eleves_classe_scolaire('d3720000-0000-4000-8000-000000000001')) then
        raise exception '4 : l''eleve est inscrit avant validation.';
    end if;
    perform pg_temp.attendre('4 S', 4, format('select public.traiter_demande_classe(%L, true)', v_demande), 'PT404');
    perform pg_temp.attendre('4 Q', 3, format('select public.traiter_demande_classe(%L, true)', v_demande), 'PT404');
    perform pg_temp.attendre('4 X', 6, format('select public.traiter_demande_classe(%L, true)', v_demande), 'PT404');
    perform pg_temp.attendre('4 liste Q', 3, format('select * from public.lister_demandes_classe(%s)', c), 'PT403');
    perform pg_temp.attendre('4 annuler O', 5, format('select public.annuler_demande_classe(%L)', v_demande), 'PT404');
    perform pg_temp.attendre('4 P', 2, format('select public.traiter_demande_classe(%L, true)', v_demande), 'ok');
    perform pg_temp.attendre('4 rejeu', 2, format('select public.traiter_demande_classe(%L, false)', v_demande), 'PT409');
    select count(*) into v_nombre
      from public.lister_eleves_classe_scolaire('d3720000-0000-4000-8000-000000000001');
    if v_nombre <> 1 then raise exception '4 : l''eleve accepte n''est pas inscrit.'; end if;
    perform pg_temp.attendre('4 deja inscrit', 4, format('select public.demander_entree_classe(%L)', v_code), 'PT409');

    -- 5 : refus (aucune inscription), puis annulation par l'eleve.
    perform pg_temp.attendre('5 O', 5, format('select public.demander_entree_classe(%L)', v_code), 'ok');
    select m.id into v_demande from public.lister_mes_demandes_classe() m;
    perform pg_temp.attendre('5 refus', 1, format('select public.traiter_demande_classe(%L, false)', v_demande), 'ok');
    select count(*) into v_nombre
      from public.lister_eleves_classe_scolaire('d3720000-0000-4000-8000-000000000001');
    if v_nombre <> 1 then raise exception '5 : un refus a inscrit l''eleve.'; end if;
    perform pg_temp.attendre('5 O bis', 5, format('select public.demander_entree_classe(%L)', v_code), 'ok');
    select m.id into v_demande from public.lister_mes_demandes_classe() m where m.statut = 'en_attente';
    perform pg_temp.attendre('5 annuler', 5, format('select public.annuler_demande_classe(%L)', v_demande), 'ok');
    perform pg_temp.attendre('5 annulee', 1, format('select public.traiter_demande_classe(%L, true)', v_demande), 'PT409');
    perform pg_temp.attendre('5 O ter', 5, format('select public.demander_entree_classe(%L)', v_code), 'ok');

    -- 6 : tables fermees, code ferme.
    perform pg_temp.attendre('6 codes', 4, 'select 1 from public.code_classe', '42501');
    perform pg_temp.attendre('6 demandes', 1, 'select 1 from public.demande_classe', '42501');
    perform pg_temp.attendre('6 fermer Q', 3, format('select public.fermer_code_classe(%s)', c), 'PT403');
    perform pg_temp.attendre('6 fermer', 2, format('select public.fermer_code_classe(%s)', c), 'ok');
    perform pg_temp.attendre('6 ferme', 4, format('select * from public.apercu_code_classe(%L)', v_code), 'PT404');
end;
$$;

reset role;

-- 7 : une demande de plus de 30 jours ne peut plus etre acceptee.
update public.demande_classe set created_at = now() - interval '31 days' where statut = 'en_attente';
select set_config('t37.vieille', (select id::text from public.demande_classe where statut = 'en_attente'), true);
set local role authenticated;
do $$
begin
    perform pg_temp.attendre('7', 1, format('select public.traiter_demande_classe(%L, true)', current_setting('t37.vieille')), 'PT409');
end;
$$;
reset role;

-- 8 : anon n'a rien, et supprimer un compte efface ses demandes.
do $$
begin
    if has_function_privilege('anon', 'public.demander_entree_classe(text)', 'execute')
       or has_function_privilege('anon', 'public.apercu_code_classe(text)', 'execute')
       or has_function_privilege('anon', 'public.traiter_demande_classe(uuid, boolean)', 'execute') then
        raise exception '8 : anon peut appeler les fonctions.';
    end if;
end;
$$;
set local role authenticated;
do $$
begin
    perform pg_temp.attendre('8 S', 4, 'select public.supprimer_mon_compte(''SUPPRIMER'')', 'ok');
    perform pg_temp.attendre('8 O', 5, 'select public.supprimer_mon_compte(''SUPPRIMER'')', 'ok');
end;
$$;
reset role;
do $$
begin
    if exists (select 1 from public.demande_classe
                where classe_id = 'd3720000-0000-4000-8000-000000000001') then
        raise exception '8 : des demandes survivent au compte supprime.';
    end if;
end;
$$;

rollback;
