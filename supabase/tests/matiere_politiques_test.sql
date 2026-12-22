-- Regression 0032 : public.matiere ne porte que les politiques du depot,
-- et une matiere personnelle reste invisible aux autres eleves.
-- A executer apres 0032 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : aucune erreur.
begin;

do $$
declare
    v_en_trop text;
begin
    select string_agg(policyname, ', ' order by policyname) into v_en_trop
    from pg_policies
    where schemaname = 'public' and tablename = 'matiere'
      and policyname not in ('matiere_select', 'matiere_write', 'matiere_personal_insert',
                             'matiere_personal_update', 'matiere_personal_delete');
    if v_en_trop is not null then
        raise exception '1: politiques inattendues sur matiere : %', v_en_trop;
    end if;
end;
$$;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d3200000-0000-4000-8000-000000000001', 't32-a@test.local', now(), '{}'),
    ('d3200000-0000-4000-8000-000000000002', 't32-b@test.local', now(), '{}');

set local role authenticated;

do $$
declare
    v_refuse boolean;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"d3200000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    insert into public.matiere (id, nom, eleve_id)
    values ('e3200000-0000-4000-8000-0000000000bb', 'Perso de B 32', public.current_eleve_id());
    if not exists (select 1 from public.matiere where id = 'e3200000-0000-4000-8000-0000000000bb') then
        raise exception '2: B ne voit pas sa matiere';
    end if;

    perform set_config('request.jwt.claims',
        '{"sub":"d3200000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    -- 3. A ne voit pas la matiere personnelle de B.
    if exists (select 1 from public.matiere where id = 'e3200000-0000-4000-8000-0000000000bb') then
        raise exception '3: A voit la matiere personnelle de B';
    end if;
    -- 4. A ne peut pas ajouter une matiere au referentiel public.
    v_refuse := false;
    begin
        insert into public.matiere (id, nom) values ('e3200000-0000-4000-8000-0000000000aa', 'Intruse 32');
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: un eleve a ajoute une matiere publique'; end if;
end;
$$;

reset role;
rollback;
