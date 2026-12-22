-- Regression 0031 : objectif de moyenne par matiere, prive a l'eleve.
-- A executer apres 0031 avec le role par defaut (postgres), sans « Run as » :
-- le script change lui-meme d'utilisateur. Donnees fictives, rollback final.
-- Succes : le script se termine sans erreur.
begin;

--  01 eleve A, 02 eleve B.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d3100000-0000-4000-8000-000000000001', 't31-a@test.local', now(), '{}'),
    ('d3100000-0000-4000-8000-000000000002', 't31-b@test.local', now(), '{}');

-- Matiere du referentiel, et matiere personnelle de B.
insert into public.matiere (id, nom, code) values
    ('e3100000-0000-4000-8000-000000000001', 'Matiere test 31', 'T31');

set local role authenticated;

do $$
declare
    v_refuse boolean;
    v_lignes integer;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d3100000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    insert into public.matiere (id, nom, eleve_id)
    values ('e3100000-0000-4000-8000-0000000000bb', 'Perso de B', public.current_eleve_id());
    perform set_config('t31.eleve_b', public.current_eleve_id()::text, true);

    perform set_config('request.jwt.claims',
        '{"sub":"d3100000-0000-4000-8000-000000000001","role":"authenticated"}', true);

    -- 1. A fixe, modifie et lit son objectif.
    insert into public.objectif_matiere (eleve_id, matiere_id, moyenne_visee)
    values (public.current_eleve_id(), 'e3100000-0000-4000-8000-000000000001', 12);
    update public.objectif_matiere set moyenne_visee = 13.5
    where matiere_id = 'e3100000-0000-4000-8000-000000000001';
    if (select moyenne_visee from public.objectif_matiere) <> 13.5 then
        raise exception '1: objectif non mis a jour';
    end if;

    -- 2. Hors echelle refuse.
    v_refuse := false;
    begin
        update public.objectif_matiere set moyenne_visee = 21;
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: objectif au-dessus de 20 accepte'; end if;

    -- 3. Pas d'objectif sur la matiere personnelle de B, ni au nom de B.
    v_refuse := false;
    begin
        insert into public.objectif_matiere (eleve_id, matiere_id, moyenne_visee)
        values (public.current_eleve_id(), 'e3100000-0000-4000-8000-0000000000bb', 10);
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: objectif sur une matiere invisible'; end if;
    v_refuse := false;
    begin
        insert into public.objectif_matiere (eleve_id, matiere_id, moyenne_visee)
        values (current_setting('t31.eleve_b')::uuid, 'e3100000-0000-4000-8000-000000000001', 10);
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: objectif cree au nom de B'; end if;

    -- 4. B ne voit ni ne modifie l'objectif de A.
    perform set_config('request.jwt.claims',
        '{"sub":"d3100000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.objectif_matiere) then
        raise exception '4: B voit l''objectif de A';
    end if;
    update public.objectif_matiere set moyenne_visee = 0;
    get diagnostics v_lignes = row_count;
    delete from public.objectif_matiere;
    if v_lignes <> 0 then raise exception '4: B a modifie l''objectif de A'; end if;

    -- 5. A supprime son objectif.
    perform set_config('request.jwt.claims',
        '{"sub":"d3100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    if (select count(*) from public.objectif_matiere) <> 1 then
        raise exception '5: B a supprime l''objectif de A';
    end if;
    delete from public.objectif_matiere;
    if exists (select 1 from public.objectif_matiere) then
        raise exception '5: suppression impossible';
    end if;
end;
$$;

reset role;

do $$
begin
    -- 6. Aucun acces anonyme.
    if has_table_privilege('anon', 'public.objectif_matiere', 'select') then
        raise exception '6: acces anonyme aux objectifs';
    end if;
end;
$$;

rollback;
