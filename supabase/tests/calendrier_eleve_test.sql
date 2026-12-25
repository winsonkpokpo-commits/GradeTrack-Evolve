-- Regression 0058 : trimestres ou semestres pour l'eleve sans ecole.
-- A executer apres 0058 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A, 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d5800000-0000-4000-8000-000000000001', 't58-a@test.local', now(), '{}'),
    ('d5800000-0000-4000-8000-000000000002', 't58-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_a uuid;
    v_b uuid;
    v_matiere uuid;
    v_an integer := extract(year from (now() at time zone 'Africa/Porto-Novo'))::integer
        - case when extract(month from (now() at time zone 'Africa/Porto-Novo')) < 8 then 1 else 0 end;
    v_t uuid[];
    v_s uuid[];
    v_n uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
    v_perso uuid;
    v_lu uuid[];
    v_refuse boolean;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d5800000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_a := public.current_eleve_id();
    insert into public.matiere (nom, eleve_id) values ('Test 58', v_a) returning id into v_matiere;

    -- 1. Par defaut : trois trimestres ; recommencer n'en ajoute pas.
    if public.choisir_calendrier() <> 'trimestre' then raise exception '1: pas de trimestre par defaut'; end if;
    perform public.choisir_calendrier();
    select array_agg(id order by rang) into v_t from public.trimestre where eleve_id = v_a and calendrier = 'trimestre';
    if cardinality(v_t) <> 3 then raise exception '1: % periodes', cardinality(v_t); end if;

    -- Une periode creee a la main peut porter le meme nom et n'est jamais touchee.
    insert into public.trimestre (eleve_id, nom) values (v_a, '1er trimestre') returning id into v_perso;

    -- 2. n1 : T1 saisie en retard (mars). n2 : T2 en janvier. n3 : T2 en mars. n4 : T3. n5 : periode a la main.
    insert into public.note (id, eleve_id, matiere_id, trimestre_id, valeur, date_evaluation, type_evaluation) values
        (v_n[1], v_a, v_matiere, v_t[1], 10, make_date(v_an + 1, 3, 10), 'devoir'),
        (v_n[2], v_a, v_matiere, v_t[2], 11, make_date(v_an + 1, 1, 10), 'devoir'),
        (v_n[3], v_a, v_matiere, v_t[2], 12, make_date(v_an + 1, 3, 10), 'devoir'),
        (v_n[4], v_a, v_matiere, v_t[3], 13, make_date(v_an + 1, 5, 10), 'devoir'),
        (v_n[5], v_a, v_matiere, v_perso, 14, make_date(v_an, 10, 10), 'devoir');
    if public.choisir_calendrier('semestre') <> 'semestre' then raise exception '2: choix ignore'; end if;
    select array_agg(id order by rang) into v_s from public.trimestre where eleve_id = v_a and calendrier = 'semestre';
    select array_agg(n.trimestre_id order by x.i) into v_lu
      from unnest(v_n) with ordinality x (id, i) join public.note n on n.id = x.id;
    if v_lu is distinct from array[v_s[1], v_s[1], v_s[2], v_s[2], v_perso] then
        raise exception '2: notes mal classees en semestres';
    end if;

    -- 3. Le choix est garde, et revenir aux trimestres rend chaque note a sa periode.
    if public.choisir_calendrier() <> 'semestre' then raise exception '3: choix perdu'; end if;
    perform public.choisir_calendrier('trimestre');
    select array_agg(n.trimestre_id order by x.i) into v_lu
      from unnest(v_n) with ordinality x (id, i) join public.note n on n.id = x.id;
    if v_lu is distinct from array[v_t[1], v_t[2], v_t[2], v_t[3], v_perso] then
        raise exception '3: le retour perd des periodes';
    end if;

    -- 4. Une note sans periode est classee par sa date ; celle d'une autre annee ne bouge pas.
    update public.note set trimestre_id = null, trimestre_autre_id = null, date_evaluation = make_date(v_an, 10, 1) where id = v_n[1];
    update public.note set trimestre_id = null, trimestre_autre_id = null, date_evaluation = make_date(v_an - 1, 10, 1) where id = v_n[2];
    perform public.choisir_calendrier();
    if (select trimestre_id from public.note where id = v_n[1]) is distinct from v_t[1] then raise exception '4: note non classee'; end if;
    if (select trimestre_id from public.note where id = v_n[2]) is not null then raise exception '4: ancienne note deplacee'; end if;

    -- 5. Calendrier inconnu, et choix ecrit directement dans la table : refuses.
    v_refuse := false;
    begin
        perform public.choisir_calendrier('mois');
    exception when sqlstate 'PT422' then v_refuse := true;
    end;
    if not v_refuse then raise exception '5: calendrier inconnu accepte'; end if;
    v_refuse := false;
    begin
        update public.eleve set calendrier = 'semestre' where id = v_a;
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '5: ecriture directe acceptee'; end if;

    -- 6. B a ses propres periodes et ne voit pas celles de A.
    perform set_config('request.jwt.claims',
        '{"sub":"d5800000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    v_b := public.current_eleve_id();
    perform public.choisir_calendrier('semestre');
    if (select count(*) from public.trimestre where calendrier is not null) <> 2
       or exists (select 1 from public.trimestre where eleve_id = v_a) then
        raise exception '6: periodes d''un autre eleve visibles';
    end if;
end;
$$;

-- 7. Relie a une ecole, l'eleve ne choisit plus.
reset role;
do $$
declare
    v_etab uuid;
    v_b uuid := (select id from public.eleve where utilisateur_id = 'd5800000-0000-4000-8000-000000000002');
begin
    insert into public.etablissement (nom, ville) values ('Ecole 58', 'Ville') returning id into v_etab;
    insert into public.liaison_eleve_etablissement (eleve_id, etablissement_id, statut)
    values (v_b, v_etab, 'actif');
end;
$$;
set local role authenticated;
do $$
declare
    v_refuse boolean := false;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d5800000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    begin
        perform public.choisir_calendrier('trimestre');
    exception when sqlstate 'PT409' then v_refuse := true;
    end;
    if not v_refuse then raise exception '7: choix accepte malgre l''ecole'; end if;
end;
$$;

rollback;
