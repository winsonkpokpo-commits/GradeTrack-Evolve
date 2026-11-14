-- Verifie que le catalogue scolaire de base est present apres les migrations.
begin;

do $$
declare
    codes_attendus text[] := array[
        'MAT', 'FRA', 'ANG', 'LV2', 'HGE', 'PHC', 'SVT',
        'INF', 'PHI', 'SES', 'EPS', 'ART', 'TEC'
    ];
    codes_manquants text[];
begin
    select array_agg(attendu.code order by attendu.code)
    into codes_manquants
    from unnest(codes_attendus) as attendu(code)
    where not exists (
        select 1
        from public.matiere as existante
        where existante.code = attendu.code
    );

    if codes_manquants is not null then
        raise exception 'Matieres manquantes dans le referentiel: %', codes_manquants;
    end if;
end;
$$;

rollback;
