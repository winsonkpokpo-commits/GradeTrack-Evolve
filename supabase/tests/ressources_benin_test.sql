-- Regression 0027 : catalogue de ressources classe par matiere et niveau.
-- A executer apres 0027. Lecture seule sauf essais annules par le rollback.
-- Succes : le script se termine sans erreur.
begin;

do $$
declare
    v_total integer;
begin
    select count(*) into v_total from public.ressource
    where id::text like 'f1000000-0000-4000-8000-0000000000%';
    if v_total < 33 then
        raise exception '1: catalogue incomplet (% ressources)', v_total;
    end if;

    -- Chaque matiere du programme a au moins une ressource.
    if exists (
        select 1
        from unnest(array['MAT', 'FRA', 'ANG', 'LV2', 'HGE', 'PHC', 'SVT', 'INF', 'PHI']) as m(code)
        where not exists (select 1 from public.ressource r where m.code = any (r.matieres))
    ) then
        raise exception '2: une matiere du programme n''a aucune ressource';
    end if;

    -- Chaque niveau du college et du lycee est couvert.
    if exists (
        select 1
        from unnest(array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']) as n(niveau)
        where not exists (select 1 from public.ressource r where n.niveau = any (r.niveaux))
    ) then
        raise exception '3: un niveau n''a aucune ressource';
    end if;

    -- Les liens restent en https.
    if exists (select 1 from public.ressource where url not like 'https://%') then
        raise exception '4: une ressource n''utilise pas https';
    end if;

    -- Les valeurs hors referentiel sont refusees.
    begin
        insert into public.ressource (titre, url, niveaux)
        values ('Niveau invalide', 'https://example.org/', array['CM2']);
        raise exception '5: un niveau inconnu aurait du etre refuse';
    exception
        when check_violation then null;
    end;
    begin
        insert into public.ressource (titre, url, matieres)
        values ('Matiere invalide', 'https://example.org/', array['XYZ']);
        raise exception '6: une matiere inconnue aurait du etre refusee';
    exception
        when check_violation then null;
    end;

    -- Le catalogue reste lisible sans connexion, mais pas modifiable.
    if not has_table_privilege('anon', 'public.ressource', 'select') then
        raise exception '7: le catalogue doit rester lisible';
    end if;
end;
$$;

-- Un eleve connecte ne peut pas modifier le catalogue (RLS).
set local role authenticated;
select set_config('request.jwt.claims',
    '{"sub":"d2700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
    v_lignes integer;
begin
    update public.ressource set titre = 'pirate'
    where id = 'f1000000-0000-4000-8000-000000000003';
    get diagnostics v_lignes = row_count;
    if v_lignes <> 0 then
        raise exception '8: un compte ordinaire a modifie le catalogue';
    end if;
end;
$$;
reset role;

rollback;
