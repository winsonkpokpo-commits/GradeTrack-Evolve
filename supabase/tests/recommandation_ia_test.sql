-- Verifie les grants et policies de la migration 0009.
begin;

select plan(8);

select ok(
    coalesce((
        select relrowsecurity
        from pg_class
        where oid = 'public.recommandation_ia'::regclass
    ), false),
    'RLS reste active sur recommandation_ia'
);

select ok(
    coalesce((
        select position('current_eleve_id' in lower(qual)) > 0
           and position('is_admin_systeme' in lower(qual)) > 0
           and position('can_read_student_data' in lower(qual)) = 0
        from pg_policies
        where schemaname = 'public'
          and tablename = 'recommandation_ia'
          and policyname = 'recommandation_select'
    ), false),
    'la lecture est limitee a l''eleve courant et a l''admin systeme'
);

select ok(
    not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
          and tablename = 'recommandation_ia'
          and cmd in ('SELECT', 'ALL')
          and policyname <> 'recommandation_select'
    ),
    'aucune autre policy ne peut elargir la lecture'
);

select ok(
    coalesce((
        select position('current_eleve_id' in lower(with_check)) > 0
           and position('is_admin_systeme' in lower(with_check)) = 0
        from pg_policies
        where schemaname = 'public'
          and tablename = 'recommandation_ia'
          and policyname = 'recommandation_insert'
    ), false),
    'seul l''eleve courant peut inserer une recommandation'
);

select ok(
    coalesce((
        select position('is_admin_systeme' in lower(qual)) > 0
           and position('is_admin_systeme' in lower(with_check)) > 0
        from pg_policies
        where schemaname = 'public'
          and tablename = 'recommandation_ia'
          and policyname = 'recommandation_update'
    ), false),
    'la mise a jour reste reservee a l''admin systeme'
);

select ok(
    coalesce((
        select position('is_admin_systeme' in lower(qual)) > 0
        from pg_policies
        where schemaname = 'public'
          and tablename = 'recommandation_ia'
          and policyname = 'recommandation_delete'
    ), false),
    'la suppression reste reservee a l''admin systeme'
);

select ok(
    has_table_privilege('authenticated', 'public.recommandation_ia', 'SELECT')
    and has_table_privilege('authenticated', 'public.recommandation_ia', 'INSERT')
    and has_table_privilege('authenticated', 'public.recommandation_ia', 'UPDATE')
    and has_table_privilege('authenticated', 'public.recommandation_ia', 'DELETE'),
    'authenticated possede les privileges SQL controles par RLS'
);

select ok(
    not has_table_privilege('anon', 'public.recommandation_ia', 'SELECT')
    and not has_table_privilege('anon', 'public.recommandation_ia', 'INSERT')
    and not has_table_privilege('anon', 'public.recommandation_ia', 'UPDATE')
    and not has_table_privilege('anon', 'public.recommandation_ia', 'DELETE'),
    'anon ne possede aucun privilege sur les recommandations'
);

select * from finish();
rollback;
