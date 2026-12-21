-- Verifie les grants, policies et garde-fous de la migration 0010.
begin;

select plan(8);

select ok(
    coalesce((
        select relrowsecurity
        from pg_class
        where oid = 'public.disponibilite_eleve'::regclass
    ), false)
    and coalesce((
        select relrowsecurity
        from pg_class
        where oid = 'public.seance_etude'::regclass
    ), false),
    'RLS est active sur les disponibilites et les seances'
);

select ok(
    coalesce((
        -- Depuis 0013 : eleve proprietaire ou admin systeme uniquement.
        select position('current_eleve_id()' in lower(qual)) > 0
           and position('is_admin_systeme()' in lower(qual)) > 0
           and position('staff' in lower(qual)) = 0
           and position('parent' in lower(qual)) = 0
        from pg_policies
        where schemaname = 'public'
          and tablename = 'plan_etude'
          and policyname = 'plan_etude_select'
    ), false),
    'la lecture des plans est privee a l''eleve et a l''admin systeme'
);

select ok(
    (
        select count(*) = 4
        from pg_policies
        where schemaname = 'public'
          and tablename = 'disponibilite_eleve'
          and policyname in (
              'disponibilite_eleve_select',
              'disponibilite_eleve_insert',
              'disponibilite_eleve_update',
              'disponibilite_eleve_delete'
          )
    )
    and not exists (
        select 1 from pg_policies
        where schemaname = 'public'
          and tablename = 'disponibilite_eleve'
          and policyname not in (
              'disponibilite_eleve_select',
              'disponibilite_eleve_insert',
              'disponibilite_eleve_update',
              'disponibilite_eleve_delete'
          )
    ),
    'les disponibilites ont uniquement les quatre policies de possession'
);

select ok(
    (
        select count(*) = 4
        from pg_policies
        where schemaname = 'public'
          and tablename = 'seance_etude'
          and policyname in (
              'seance_etude_select',
              'seance_etude_insert',
              'seance_etude_update',
              'seance_etude_delete'
          )
    )
    and not exists (
        select 1 from pg_policies
        where schemaname = 'public'
          and tablename = 'seance_etude'
          and policyname not in (
              'seance_etude_select',
              'seance_etude_insert',
              'seance_etude_update',
              'seance_etude_delete'
          )
    ),
    'les seances ont uniquement les policies liees au proprietaire du plan'
);

select ok(
    has_table_privilege('authenticated', 'public.disponibilite_eleve', 'SELECT')
    and has_table_privilege('authenticated', 'public.disponibilite_eleve', 'INSERT')
    and has_table_privilege('authenticated', 'public.disponibilite_eleve', 'UPDATE')
    and has_table_privilege('authenticated', 'public.disponibilite_eleve', 'DELETE')
    and has_table_privilege('authenticated', 'public.seance_etude', 'SELECT')
    and has_table_privilege('authenticated', 'public.seance_etude', 'INSERT')
    and has_table_privilege('authenticated', 'public.seance_etude', 'UPDATE')
    and has_table_privilege('authenticated', 'public.seance_etude', 'DELETE'),
    'authenticated possede les privileges necessaires, controles par RLS'
);

select ok(
    not has_table_privilege('anon', 'public.disponibilite_eleve', 'SELECT')
    and not has_table_privilege('anon', 'public.disponibilite_eleve', 'INSERT')
    and not has_table_privilege('anon', 'public.seance_etude', 'SELECT')
    and not has_table_privilege('anon', 'public.seance_etude', 'INSERT'),
    'anon ne possede aucun privilege sur les donnees de planification'
);

select ok(
    exists (
        select 1
        from pg_trigger
        where tgrelid = 'public.seance_etude'::regclass
          and tgname = 'trg_valider_seance_etude'
          and not tgisinternal
    ),
    'un trigger valide les disponibilites et les chevauchements'
);

select ok(
    coalesce((
        select prosecdef
        from pg_proc
        where oid = 'public.valider_seance_etude()'::regprocedure
    ), false)
    and not has_function_privilege(
        'authenticated',
        'public.valider_seance_etude()',
        'EXECUTE'
    ),
    'le trigger utilise une fonction privee security definer'
);

select * from finish();
rollback;
