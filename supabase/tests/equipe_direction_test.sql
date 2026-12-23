-- Regression 0040 : equipe de direction.
-- A executer apres 0040 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 createur, 2 censeur, 3 surveillant, 4 candidat, 5 autre ecole, 6 eleve.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d4000000-0000-4000-8000-00000000000' || n)::uuid, 't40-' || n || '@test.local', now(),
       case when n between 2 and 4 then '{"type_compte":"admin_etablissement"}'::jsonb else '{}'::jsonb end
  from generate_series(1, 6) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d4000000-0000-4000-8000-000000000001', 'd4000000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d4010000-0000-4000-8000-000000000001', 'Ecole T40', 'Ville', 'ceg', 'd4000000-0000-4000-8000-000000000001'),
    ('d4010000-0000-4000-8000-000000000002', 'Autre T40', 'Ville', 'ceg', 'd4000000-0000-4000-8000-000000000005');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d4020000-0000-4000-8000-000000000001', 'd4010000-0000-4000-8000-000000000001', '6e A', '6e');
insert into public.demande_admin_etablissement (id, etablissement_id, utilisateur_id)
select ('d4030000-0000-4000-8000-00000000000' || n)::uuid, 'd4010000-0000-4000-8000-000000000001',
       ('d4000000-0000-4000-8000-00000000000' || n)::uuid
  from generate_series(2, 4) n;

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d4000000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;
-- Transaction d'ecriture : code d'erreur attendu, ou « ok ».
create function pg_temp.attendre(p_etape text, p_compte integer, p_sql text, p_attendu text)
returns void language plpgsql as $$
declare v_obtenu text := 'ok'; n integer;
begin
    perform pg_temp.compte(p_compte);
    begin
        execute p_sql;
        get diagnostics n = row_count;
        if n = 0 then v_obtenu := 'rien'; end if;
    exception when others then v_obtenu := sqlstate;
    end;
    if v_obtenu <> p_attendu then
        raise exception '% : attendu %, obtenu %.', p_etape, p_attendu, v_obtenu;
    end if;
end;
$$;
-- Transaction en lecture seule, comme les GET de PostgREST. L'erreur finale
-- annule la sous-transaction, et donc la lecture seule.
create function pg_temp.lire(p_etape text, p_compte integer, p_sql text, p_attendu text)
returns void language plpgsql as $$
declare v_obtenu text;
begin
    begin
        perform pg_temp.compte(p_compte);
        perform set_config('transaction_read_only', 'on', true);
        execute p_sql into v_obtenu;
        raise exception using errcode = 'T4000', message = coalesce(v_obtenu, 'nul');
    exception
        when sqlstate 'T4000' then v_obtenu := sqlerrm;
        when others then v_obtenu := sqlstate;
    end;
    if v_obtenu <> p_attendu then
        raise exception '% : attendu %, obtenu %.', p_etape, p_attendu, v_obtenu;
    end if;
end;
$$;

set local role authenticated;
do $$
declare
    e constant uuid := 'd4010000-0000-4000-8000-000000000001';
    c constant uuid := 'd4020000-0000-4000-8000-000000000001';
    d constant text := 'select public.traiter_demande_direction(''d4030000-0000-4000-8000-00000000000%s'', %s, %L)';
    m constant text := 'select public.modifier_membre_direction(%L, ''d4000000-0000-4000-8000-00000000000%s'', %L)';
    profil constant text := 'select public.modifier_profil_etablissement(''d4010000-0000-4000-8000-000000000001'', ''Ecole T40'', ''Ville'', ''ceg'', '''', '''', ''semestre'')';
    annee constant text := 'select public.ouvrir_annee_scolaire(''d4010000-0000-4000-8000-000000000001'', ''2026-2027'', ''[{"nom":"S1","date_debut":"2026-09-14","date_fin":"2027-01-30"},{"nom":"S2","date_debut":"2027-02-01","date_fin":"2027-06-30"}]'')';
    classe constant text := 'insert into public.classe (etablissement_id, nom, niveau) values (''d4010000-0000-4000-8000-000000000001'', %L, ''5e'')';
begin
    -- 1 : le directeur traite les demandes et choisit la fonction.
    perform pg_temp.attendre('1 autre ecole', 5, format(d, 2, 'true', 'censeur'), 'PT403');
    perform pg_temp.attendre('1 candidat', 2, format(d, 2, 'true', 'directeur'), 'PT403');
    perform pg_temp.attendre('1 inconnue', 1, format(d, 2, 'true', 'roi'), 'PT422');
    perform pg_temp.attendre('1 censeur', 1, format(d, 2, 'true', 'censeur'), 'ok');
    perform pg_temp.attendre('1 surveillant', 1, format(d, 3, 'true', 'surveillant'), 'ok');
    perform pg_temp.attendre('1 deja traitee', 1, format(d, 3, 'true', 'directeur'), 'PT404');

    -- 2 : le censeur gere les classes, pas l'etablissement ni l'equipe.
    perform pg_temp.attendre('2 classe', 2, format(classe, '5e C'), 'ok');
    perform pg_temp.attendre('2 code', 2, format('select public.renouveler_code_classe(%L)', c), 'ok');
    perform pg_temp.attendre('2 profil', 2, profil, '42501');
    perform pg_temp.attendre('2 annee', 2, annee, 'PT403');
    perform pg_temp.attendre('2 demande', 2, format(d, 4, 'true', 'directeur'), 'PT403');
    perform pg_temp.attendre('2 ancienne entree', 2, 'select public.traiter_demande_admin_etablissement(''d4030000-0000-4000-8000-000000000004'', true)', 'PT403');
    perform pg_temp.attendre('2 promotion', 2, format(m, e, 2, 'directeur'), 'PT403');
    perform pg_temp.lire('2 demandes', 2, 'select count(*)::text from public.lister_demandes_admin_a_traiter()', '0');
    perform pg_temp.lire('2 annees', 2, format('select count(*)::text from public.lister_annees_scolaires(%L)', e), '0');

    -- 3 : le surveillant lit tout ce qui est utile et n'ecrit rien.
    perform pg_temp.lire('3 classes', 3, 'select count(*)::text from public.lister_classes_scolaires_gerees()', '2');
    perform pg_temp.lire('3 fonction', 3, 'select x.fonction from public.lister_etablissements_admin() x', 'surveillant');
    perform pg_temp.lire('3 eleves', 3, format('select count(*)::text from public.lister_eleves_classe_scolaire(%L)', c), '0');
    perform pg_temp.lire('3 annees', 3, format('select count(*)::text from public.lister_annees_scolaires(%L)', e), '0');
    perform pg_temp.lire('3 validation', 3, format('select public.peut_valider_entree_classe(%L)::text', c), 'false');
    perform pg_temp.lire('3 demandes', 3, format('select 1::text from public.lister_demandes_classe(%L)', c), 'PT403');
    perform pg_temp.lire('3 table classe', 3, format('select count(*)::text from public.classe where etablissement_id = %L', e), '2');
    perform pg_temp.attendre('3 inserer', 3, format(classe, '5e X'), '42501');
    perform pg_temp.attendre('3 renommer', 3, format('update public.classe set nom = ''X'' where id = %L', c), 'rien');
    perform pg_temp.attendre('3 supprimer', 3, format('delete from public.classe where id = %L', c), 'rien');
    perform pg_temp.attendre('3 trimestre', 3, format('insert into public.trimestre (classe_id, nom) values (%L, ''T1'')', c), '42501');
    perform pg_temp.attendre('3 ancien droit', 3, format('select 1 where public.can_manage_establishment(%L)', e), 'rien');
    perform pg_temp.attendre('3 ancien droit censeur', 2, format('select 1 where public.can_manage_establishment(%L)', e), 'ok');
    perform pg_temp.attendre('3 code', 3, format('select public.renouveler_code_classe(%L)', c), 'PT403');
    perform pg_temp.attendre('3 liste', 3, format('select * from public.importer_liste_classe(%L, ''[{"nom":"A","prenom":"B"}]'')', c), 'PT403');
    perform pg_temp.attendre('3 professeur', 3, format('select * from public.ajouter_professeur_classe(%L, ''x@test.local'', null)', c), '42501');
    perform pg_temp.attendre('3 profil', 3, profil, '42501');
    perform pg_temp.attendre('3 annee', 3, annee, 'PT403');
    perform pg_temp.attendre('3 equipe', 3, format(m, e, 2, null), 'PT403');

    -- 4 : l'equipe ; e-mails pour le directeur seulement, rien hors de l'ecole.
    perform pg_temp.lire('4 directeur', 1, format('select count(*) || ''/'' || count(x.email) from public.lister_equipe_direction(%L) x', e), '3/3');
    perform pg_temp.lire('4 surveillant', 3, format('select count(*) || ''/'' || count(x.email) from public.lister_equipe_direction(%L) x', e), '3/0');
    perform pg_temp.lire('4 autre', 5, format('select 1::text from public.lister_equipe_direction(%L)', e), 'PT403');
    perform pg_temp.lire('4 eleve', 6, format('select 1::text from public.lister_equipe_direction(%L)', e), 'PT403');

    -- 5 : changer, proteger, retirer.
    perform pg_temp.attendre('5 soi', 1, format(m, e, 1, 'censeur'), 'PT409');
    perform pg_temp.attendre('5 promouvoir', 1, format(m, e, 2, 'directeur'), 'ok');
    perform pg_temp.attendre('5 createur', 2, format(m, e, 1, null), 'PT409');
    perform pg_temp.attendre('5 profil', 2, profil, 'ok');
    perform pg_temp.attendre('5 annee', 2, annee, 'ok');
    perform pg_temp.attendre('5 inconnu', 1, format(m, e, 6, 'censeur'), 'PT404');
    perform pg_temp.attendre('5 retirer', 1, format(m, e, 3, null), 'ok');
    perform pg_temp.lire('5 plus rien', 3, 'select count(*)::text from public.lister_classes_scolaires_gerees()', '0');
    perform pg_temp.lire('5 role', 3, 'select public.current_user_role()::text', 'eleve');
    perform pg_temp.attendre('5 redemande', 3, format('select public.demander_acces_admin_etablissement(%L)', e), 'ok');
    perform pg_temp.attendre('5 refus', 1, format(d, 4, 'false', null), 'ok');
end;
$$;
reset role;

do $$
begin
    if has_function_privilege('anon', 'public.modifier_membre_direction(uuid, uuid, text)', 'execute')
       or has_function_privilege('anon', 'public.traiter_demande_direction(uuid, boolean, text)', 'execute')
       or has_function_privilege('authenticated', 'public.exiger_directeur(uuid)', 'execute')
       or has_table_privilege('authenticated', 'public.admin_etablissement_membre', 'update') then
        raise exception '6 : droits incorrects.';
    end if;
end;
$$;

rollback;
