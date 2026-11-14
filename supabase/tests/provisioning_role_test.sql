-- Regression: public Auth metadata cannot assign an elevated application role.
-- Run after migrations 0001-0004 as postgres/supabase_admin.
begin;

do $$
declare
    test_user_id uuid := gen_random_uuid();
    actual_role public.role_utilisateur;
begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (
        test_user_id,
        'role-escalation-' || test_user_id::text || '@test.local',
        jsonb_build_object(
            'nom', 'Regression',
            'prenom', 'Test',
            'role', 'admin_systeme'
        )
    );

    select role into actual_role
    from public.utilisateur
    where id = test_user_id;

    if actual_role is distinct from 'eleve'::public.role_utilisateur then
        raise exception 'Expected public signup role eleve, got %', actual_role;
    end if;

    if not exists (
        select 1 from public.eleve where utilisateur_id = test_user_id
    ) then
        raise exception 'Expected an eleve profile for public signup';
    end if;
end;
$$;

rollback;
