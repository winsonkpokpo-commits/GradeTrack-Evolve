-- Verifie les tags publics et l'isolation des retours personnels.
begin;

select plan(6);

select ok(
    exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'ressource'
          and column_name = 'tags'
          and data_type = 'ARRAY'
    ),
    'le catalogue expose des tags'
);

select ok(
    coalesce((
        select relrowsecurity
        from pg_class
        where oid = 'public.feedback_ressource'::regclass
    ), false),
    'RLS est active sur les retours'
);

select ok(
    coalesce((
        select position('can_write_own_student_data' in lower(qual)) > 0
        from pg_policies
        where schemaname = 'public'
          and tablename = 'feedback_ressource'
          and policyname = 'feedback_ressource_select'
    ), false),
    'un eleve ne lit que ses propres retours'
);

select ok(
    coalesce((
        select position('can_write_own_student_data' in lower(with_check)) > 0
        from pg_policies
        where schemaname = 'public'
          and tablename = 'feedback_ressource'
          and policyname = 'feedback_ressource_insert'
    ), false),
    'un eleve ne peut inserer un retour qu''en son nom'
);

select ok(
    has_table_privilege('authenticated', 'public.feedback_ressource', 'SELECT')
    and has_table_privilege('authenticated', 'public.feedback_ressource', 'INSERT')
    and has_table_privilege('authenticated', 'public.feedback_ressource', 'UPDATE')
    and not has_table_privilege('anon', 'public.feedback_ressource', 'SELECT')
    and not has_table_privilege('anon', 'public.feedback_ressource', 'INSERT'),
    'les privileges SQL correspondent aux policies RLS'
);

select ok(
    (select count(*) >= 2 from public.ressource where cardinality(tags) > 0),
    'le catalogue contient des ressources initiales taguees'
);

select * from finish();
rollback;
