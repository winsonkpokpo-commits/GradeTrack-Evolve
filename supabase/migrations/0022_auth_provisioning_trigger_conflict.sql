begin;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_full_name text;
    v_name_parts text[];
    v_nom text;
    v_prenom text;
    v_constraint_name text;
begin
    if nullif(btrim(new.email), '') is null then
        raise warning
            'Skipping application profile provisioning for auth user %: email is missing',
            new.id;
        return new;
    end if;

    v_full_name := nullif(
        regexp_replace(
            coalesce(
                nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
                ''
            ),
            '\s+',
            ' ',
            'g'
        ),
        ''
    );
    v_name_parts := regexp_split_to_array(coalesce(v_full_name, ''), '\s+');

    v_nom := coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'nom'), ''),
        nullif(btrim(new.raw_user_meta_data ->> 'family_name'), ''),
        case
            when array_length(v_name_parts, 1) > 1
                then v_name_parts[array_length(v_name_parts, 1)]
        end,
        'Utilisateur'
    );
    v_prenom := coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'prenom'), ''),
        nullif(btrim(new.raw_user_meta_data ->> 'given_name'), ''),
        nullif(v_name_parts[1], ''),
        'Utilisateur'
    );

    begin
        insert into public.utilisateur (id, email, nom, prenom, role)
        values (
            new.id,
            new.email,
            v_nom,
            v_prenom,
            'eleve'::public.role_utilisateur
        )
        on conflict (id) do update
        set email = excluded.email,
            nom = excluded.nom,
            prenom = excluded.prenom;
    exception
        when unique_violation then
            get stacked diagnostics v_constraint_name = constraint_name;
            if v_constraint_name = 'utilisateur_email_key' then
                raise warning
                    'Skipping application profile provisioning for auth user %: email already belongs to another profile',
                    new.id;
                return new;
            end if;
            raise;
    end;

    insert into public.eleve (utilisateur_id)
    select id
    from public.utilisateur
    where id = new.id
      and role = 'eleve'::public.role_utilisateur
    on conflict (utilisateur_id) do nothing;

    return new;
end;
$$;

do $$
declare
    v_trigger record;
begin
    for v_trigger in
        select t.tgname
        from pg_catalog.pg_trigger as t
        join pg_catalog.pg_proc as p on p.oid = t.tgfoid
        join pg_catalog.pg_namespace as function_schema
            on function_schema.oid = p.pronamespace
        where t.tgrelid = 'auth.users'::regclass
          and not t.tgisinternal
          and function_schema.nspname = 'public'
          and p.proname = 'handle_new_user'
    loop
        execute format('drop trigger %I on auth.users', v_trigger.tgname);
    end loop;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

commit;
