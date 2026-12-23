-- Regression 0050 : messagerie professeur-parent.
-- A executer apres 0050 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de la 6e A, 5 prof de la 6e B,
-- 6 eleve (6e A), 7 eleve (6e B), 8 parent de 6, 9 parent dont le lien est en attente.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d5000000-0000-4000-8000-00000000000' || n)::uuid, 't50-' || n || '@test.local', now(), '{}'
  from generate_series(1, 9) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d5000000-0000-4000-8000-000000000001', 'd5000000-0000-4000-8000-000000000002', 'd5000000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d5000000-0000-4000-8000-000000000004', 'd5000000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d5010000-0000-4000-8000-000000000001', 'Ecole T50', 'Ville', 'ceg', 'd5000000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d5010000-0000-4000-8000-000000000001', 'd5000000-0000-4000-8000-000000000002', 'd5000000-0000-4000-8000-000000000001', 'censeur'),
    ('d5010000-0000-4000-8000-000000000001', 'd5000000-0000-4000-8000-000000000003', 'd5000000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d5020000-0000-4000-8000-000000000001', 'd5010000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d5020000-0000-4000-8000-000000000002', 'd5010000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id)
select ('d5030000-0000-4000-8000-00000000000' || n)::uuid, ('d5000000-0000-4000-8000-00000000000' || n)::uuid,
       'd5010000-0000-4000-8000-000000000001' from generate_series(4, 5) n;
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id)
select ('d5030000-0000-4000-8000-00000000000' || n)::uuid, ('d5020000-0000-4000-8000-00000000000' || n - 3)::uuid,
       'd5010000-0000-4000-8000-000000000001' from generate_series(4, 5) n;
insert into public.matiere (id, nom, code) values ('d5040000-0000-4000-8000-000000000001', 'A Maths T50', 'T50M');
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient) values
    ('d5010000-0000-4000-8000-000000000001', 'd5020000-0000-4000-8000-000000000001', 'd5040000-0000-4000-8000-000000000001', 4);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id) values
    ('d5020000-0000-4000-8000-000000000001', 'd5040000-0000-4000-8000-000000000001', 'd5030000-0000-4000-8000-000000000004');
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d5060000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd5010000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d5000000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (liaison_id, classe_id, etablissement_id, statut)
select ('d5060000-0000-4000-8000-00000000000' || n)::uuid, ('d5020000-0000-4000-8000-00000000000' || n - 5)::uuid,
       'd5010000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent'
 where id in ('d5000000-0000-4000-8000-000000000008', 'd5000000-0000-4000-8000-000000000009');
insert into public.parent (utilisateur_id, eleve_id, lien, statut, consenti_le)
select x.u, e.id, 'mere', x.s, x.c
  from (values ('d5000000-0000-4000-8000-000000000008'::uuid, 'actif', now()),
               ('d5000000-0000-4000-8000-000000000009'::uuid, 'en_attente', null)) x (u, s, c)
  join public.eleve e on e.utilisateur_id = 'd5000000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d5000000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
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
-- Identifiants lus une fois : les comptes de test ne voient pas toutes les tables.
select set_config('t50.e6', (select id::text from public.eleve where utilisateur_id = 'd5000000-0000-4000-8000-000000000006'), true),
       set_config('t50.e7', (select id::text from public.eleve where utilisateur_id = 'd5000000-0000-4000-8000-000000000007'), true);

set local role authenticated;
do $$
declare
    e6 constant uuid := current_setting('t50.e6')::uuid;
    e7 constant uuid := current_setting('t50.e7')::uuid;
    p4 constant uuid := 'd5000000-0000-4000-8000-000000000004';
    p5 constant uuid := 'd5000000-0000-4000-8000-000000000005';
    p8 constant uuid := 'd5000000-0000-4000-8000-000000000008';
    p9 constant uuid := 'd5000000-0000-4000-8000-000000000009';
    r jsonb; v uuid; v2 uuid; n integer; m text; mien text;
begin
    -- 1 : a qui ecrire : le parent voit le professeur de la classe, et inversement.
    perform pg_temp.compte(8);
    r := public.mes_conversations();
    if jsonb_array_length(r) <> 1 or r->0->>'interlocuteur_id' <> p4::text or r->0->'matieres' <> '["A Maths T50"]'
       or r->0->>'id' is not null or not (r->0->>'ouverte')::boolean or (r->0->>'je_suis_professeur')::boolean then raise exception '1 parent : %', r; end if;
    perform pg_temp.compte(4);
    r := public.mes_conversations();
    if jsonb_array_length(r) <> 1 or r->0->>'interlocuteur_id' <> p8::text or r->0->>'lien' <> 'mere' or r->0->>'classe' <> '6e A' then raise exception '1 prof : %', r; end if;
    foreach n in array array[1, 3, 5, 6, 9] loop
        perform pg_temp.compte(n);
        if public.mes_conversations() <> '[]' then raise exception '1 : % voit une liste', n; end if;
        perform pg_temp.refus('1 envoi ' || n, format('select public.envoyer_message(%L, %L, ''x'')', e6, case when n = 9 then p4 else p8 end), 'echange_non_autorise');
    end loop;
    perform pg_temp.compte(8);
    perform pg_temp.refus('1 autre prof', format('select public.envoyer_message(%L, %L, ''x'')', e6, p5), 'echange_non_autorise');
    perform pg_temp.refus('1 autre eleve', format('select public.envoyer_message(%L, %L, ''x'')', e7, p5), 'echange_non_autorise');
    perform pg_temp.refus('1 soi', format('select public.envoyer_message(%L, %L, ''x'')', e6, p8), 'echange_non_autorise');
    perform pg_temp.refus('1 vide', format('select public.envoyer_message(%L, %L, E'' \n '')', e6, p4), 'message_invalide');
    perform pg_temp.refus('1 long', format('select public.envoyer_message(%L, %L, repeat(''x'', 1001))', e6, p4), 'message_invalide');

    -- 2 : une seule conversation, dans les deux sens ; lu quand on l'ouvre.
    v := public.envoyer_message(e6, p4, '  Bonjour  ');
    if public.messages_non_lus() <> 0 then raise exception '2 mes messages'; end if;
    perform pg_temp.compte(4);
    if public.messages_non_lus() <> 1 or (public.mes_conversations()->0->>'non_lus')::integer <> 1 then raise exception '2 non lu'; end if;
    r := public.lire_conversation(v);
    if r->0->>'texte' <> 'Bonjour' or (r->0->>'de_moi')::boolean or public.messages_non_lus() <> 0 then raise exception '2 lu : %', r; end if;
    m := r->0->>'id';
    v2 := public.envoyer_message(e6, p8, 'Reponse');
    if v2 <> v then raise exception '2 deux conversations'; end if;
    r := public.lire_conversation(v);
    mien := r->1->>'id';
    if jsonb_array_length(r) <> 2 or not (r->1->>'de_moi')::boolean then raise exception '2 ordre : %', r; end if;
    perform pg_temp.compte(8);
    if public.messages_non_lus() <> 1 or public.mes_conversations()->0->'dernier'->>'texte' <> 'Reponse' then raise exception '2 parent'; end if;

    -- 3 : personne d'autre ne lit ; la direction ne voit rien sans signalement.
    foreach n in array array[1, 2, 3, 5, 6, 9] loop
        perform pg_temp.compte(n);
        perform pg_temp.refus('3 lire ' || n, format('select public.lire_conversation(%L)', v), 'conversation_introuvable');
        perform pg_temp.refus('3 signaler ' || n, format('select public.signaler_message(%L)', m), 'message_introuvable');
        if public.lister_signalements() <> '[]' or public.messages_non_lus() <> 0 then raise exception '3 : %', n; end if;
    end loop;

    -- 4 : on signale le message recu, pas le sien ; l'auteur ne l'apprend pas.
    perform pg_temp.compte(4);
    perform pg_temp.refus('4 le mien', format('select public.signaler_message(%L)', mien), 'message_introuvable');
    perform pg_temp.compte(1);
    perform pg_temp.refus('4 pas signale', format('select public.traiter_signalement(%L)', mien), 'signalement_introuvable');
    perform pg_temp.compte(8);
    perform public.signaler_message(mien::uuid);
    if not (public.lire_conversation(v)->1->>'signale')::boolean then raise exception '4 signale'; end if;
    perform pg_temp.compte(4);
    if (public.lire_conversation(v)->1->>'signale')::boolean then raise exception '4 auteur informe'; end if;
    foreach n in array array[3, 4, 5, 8] loop
        perform pg_temp.compte(n);
        if public.lister_signalements() <> '[]' then raise exception '4 liste %', n; end if;
        perform pg_temp.refus('4 traiter ' || n, format('select public.traiter_signalement(%L)', mien), 'signalement_introuvable');
    end loop;
    foreach n in array array[1, 2] loop
        perform pg_temp.compte(n);
        r := public.lister_signalements();
        if jsonb_array_length(r) <> 1 or r->0->>'texte' <> 'Reponse' or r->0->'avant'->0->>'texte' <> 'Bonjour' then raise exception '4 direction : %', r; end if;
    end loop;
    perform public.traiter_signalement(mien::uuid);
    if public.lister_signalements()->0->>'traite_le' is null then raise exception '4 traite'; end if;

    -- 5 : 30 messages par jour et par personne.
    perform pg_temp.compte(8);
    for n in 2..30 loop perform public.envoyer_message(e6, p4, 'm' || n); end loop;
    perform pg_temp.refus('5 limite', format('select public.envoyer_message(%L, %L, ''x'')', e6, p4), 'messages_limite');
    perform pg_temp.compte(4);
    perform public.envoyer_message(e6, p8, 'encore');
    perform set_config('t50.v', v::text, true);
end;
$$;
reset role;

-- 6 : professeur retire de la classe : lecture seule des deux cotes.
delete from public.professeur_classe where professeur_id = 'd5030000-0000-4000-8000-000000000004';
set local role authenticated;
do $$
declare n integer; r jsonb;
begin
    foreach n in array array[4, 8] loop
        perform pg_temp.compte(n);
        r := public.mes_conversations();
        if jsonb_array_length(r) <> 1 or (r->0->>'ouverte')::boolean or jsonb_array_length(public.lire_conversation(current_setting('t50.v')::uuid)) <> 32 then raise exception '6 : % %', n, r; end if;
        perform pg_temp.refus('6 envoi', format('select public.envoyer_message(%L, %L, ''x'')', current_setting('t50.e6'),
            case when n = 4 then 'd5000000-0000-4000-8000-000000000008' else 'd5000000-0000-4000-8000-000000000004' end), 'echange_non_autorise');
    end loop;
end;
$$;
reset role;

-- 7 : lien retire : le parent ne lit plus rien.
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id) values
    ('d5030000-0000-4000-8000-000000000004', 'd5020000-0000-4000-8000-000000000001', 'd5010000-0000-4000-8000-000000000001');
update public.parent set statut = 'revoque', revoque_le = now() where utilisateur_id = 'd5000000-0000-4000-8000-000000000008';
set local role authenticated;
do $$
begin
    perform pg_temp.compte(8);
    if public.mes_conversations() <> '[]' or public.messages_non_lus() <> 0 then raise exception '7 liste'; end if;
    perform pg_temp.refus('7 lire', format('select public.lire_conversation(%L)', current_setting('t50.v')), 'conversation_introuvable');
    perform pg_temp.refus('7 envoi', format('select public.envoyer_message(%L, ''d5000000-0000-4000-8000-000000000004'', ''x'')', current_setting('t50.e6')), 'echange_non_autorise');
    perform pg_temp.compte(4);
    if (public.mes_conversations()->0->>'ouverte')::boolean then raise exception '7 prof'; end if;
    perform pg_temp.refus('7 envoi prof', format('select public.envoyer_message(%L, ''d5000000-0000-4000-8000-000000000008'', ''x'')', current_setting('t50.e6')), 'echange_non_autorise');
    -- 8 : le parent supprime son compte : ses echanges partent avec lui.
    perform pg_temp.compte(8);
    perform public.supprimer_mon_compte('SUPPRIMER');
    perform pg_temp.compte(4);
    if public.mes_conversations() <> '[]' then raise exception '8 reste'; end if;
end;
$$;
reset role;

-- 9 : aucune porte directe.
do $$
begin
    if has_table_privilege('authenticated', 'public.message_ecole', 'select')
       or has_table_privilege('authenticated', 'public.conversation_ecole', 'select')
       or has_function_privilege('authenticated', 'public.echanges_permis()', 'execute')
       or has_function_privilege('authenticated', 'public.conversations_lisibles()', 'execute')
       or has_function_privilege('anon', 'public.envoyer_message(uuid, uuid, text)', 'execute') then
        raise exception '9 : droits incorrects.';
    end if;
end;
$$;
rollback;
