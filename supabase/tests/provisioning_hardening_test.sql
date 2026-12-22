-- Run as postgres/supabase_admin after migrations 0001-0022.
begin;

do $$
declare
    v_existing_id uuid := gen_random_uuid();
    v_conflicting_id uuid := gen_random_uuid();
    v_regular_id uuid := gen_random_uuid();
    v_conflict_email text := 'provision-conflict-' || gen_random_uuid() || '@test.local';
    v_regular_email text := 'provision-regular-' || gen_random_uuid() || '@test.local';
    v_trigger_count integer;
    v_actual_role public.role_utilisateur;
    v_nom text;
    v_prenom text;
begin
    select count(*)
    into v_trigger_count
    from pg_catalog.pg_trigger as t
    join pg_catalog.pg_proc as p on p.oid = t.tgfoid
    join pg_catalog.pg_namespace as function_schema
        on function_schema.oid = p.pronamespace
    where t.tgrelid = 'auth.users'::regclass
      and not t.tgisinternal
      and function_schema.nspname = 'public'
      and p.proname = 'handle_new_user';

    if v_trigger_count <> 1 then
        raise exception 'Expected one provisioning trigger, found %', v_trigger_count;
    end if;

    insert into public.utilisateur (id, email, nom, prenom, role)
    values (
        v_existing_id,
        v_conflict_email,
        'Profil',
        'Existant',
        'eleve'::public.role_utilisateur
    );
    -- Depuis 0026, un profil sans compte Auth et sans donnee est retire a la
    -- reinscription ; celui-ci est reference, il doit donc etre conserve.
    insert into public.notification (utilisateur_id, message)
    values (v_existing_id, 'donnee qui reference le profil');

    insert into auth.users (id, email, raw_user_meta_data)
    values (
        v_conflicting_id,
        v_conflict_email,
        '{"full_name":"Nouvel Utilisateur"}'::jsonb
    );

    if not exists (
        select 1 from auth.users where id = v_conflicting_id
    ) then
        raise exception 'The duplicate profile email prevented auth.users insertion';
    end if;

    if not exists (
        select 1
        from public.utilisateur
        where id = v_existing_id
          and email = v_conflict_email
          and nom = 'Profil'
    ) then
        raise exception 'The existing profile identity was changed';
    end if;

    if exists (
        select 1 from public.utilisateur where id = v_conflicting_id
    ) then
        raise exception 'A duplicate profile was created for a conflicting email';
    end if;

    insert into auth.users (id, email, raw_user_meta_data)
    values (
        v_regular_id,
        v_regular_email,
        '{"full_name":"Jane Doe","role":"admin_systeme"}'::jsonb
    );

    select role, nom, prenom
    into v_actual_role, v_nom, v_prenom
    from public.utilisateur
    where id = v_regular_id;

    if v_actual_role is distinct from 'eleve'::public.role_utilisateur then
        raise exception 'Expected public signups to receive role eleve';
    end if;
    if v_nom is distinct from 'Doe' or v_prenom is distinct from 'Jane' then
        raise exception 'Expected Google full_name to provision Doe Jane, got % %',
            v_prenom, v_nom;
    end if;
    if not exists (
        select 1 from public.eleve where utilisateur_id = v_regular_id
    ) then
        raise exception 'Expected an eleve profile for the regular signup';
    end if;
end;
$$;

rollback;
