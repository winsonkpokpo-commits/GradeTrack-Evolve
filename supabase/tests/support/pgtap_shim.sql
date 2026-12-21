-- Sous-ensemble minimal de pgTAP pour executer supabase/tests/*.sql dans la base
-- de test jetable (PGlite, local et CI). NE JAMAIS appliquer sur Supabase : la-bas,
-- utiliser la vraie extension (create extension pgtap).
-- Fonctions couvertes : plan, ok, is, throws_ok, lives_ok, finish.
create table if not exists public.__tap (
    n serial primary key,
    passe boolean not null,
    description text
);
create table if not exists public.__tap_plan (prevu integer not null);

create or replace function public.plan(p_prevu integer)
returns text language plpgsql as $$
begin
    delete from public.__tap;
    delete from public.__tap_plan;
    insert into public.__tap_plan values (p_prevu);
    return '1..' || p_prevu;
end;
$$;

create or replace function public.ok(p_ok boolean, p_description text default null)
returns text language plpgsql as $$
declare
    v_n integer;
begin
    insert into public.__tap (passe, description)
    values (coalesce(p_ok, false), p_description)
    returning n into v_n;
    return case when coalesce(p_ok, false) then 'ok ' else 'not ok ' end
        || v_n || coalesce(' - ' || p_description, '');
end;
$$;

create or replace function public.is(p_obtenu anyelement, p_attendu anyelement, p_description text default null)
returns text language plpgsql as $$
begin
    if p_obtenu is distinct from p_attendu then
        raise notice '# % : obtenu %, attendu %', p_description, p_obtenu, p_attendu;
    end if;
    return public.ok(p_obtenu is not distinct from p_attendu, p_description);
end;
$$;

-- Capture volontaire de toute erreur : c'est l'objet meme de l'assertion, et le
-- resultat (code obtenu ou absence d'erreur) est enregistre, jamais ignore.
create or replace function public.throws_ok(
    p_sql text,
    p_code text,
    p_message text default null,
    p_description text default null
)
returns text language plpgsql as $$
declare
    v_code text;
    v_message text;
begin
    begin
        execute p_sql;
    exception when others then
        get stacked diagnostics v_code = returned_sqlstate, v_message = message_text;
        if v_code = p_code and (p_message is null or v_message = p_message) then
            return public.ok(true, p_description);
        end if;
        raise notice '# % : erreur % « % », attendu % « % »',
            p_description, v_code, v_message, p_code, coalesce(p_message, '*');
        return public.ok(false, p_description);
    end;
    raise notice '# % : aucune erreur, attendu %', p_description, p_code;
    return public.ok(false, p_description);
end;
$$;

create or replace function public.lives_ok(p_sql text, p_description text default null)
returns text language plpgsql as $$
declare
    v_code text;
    v_message text;
begin
    begin
        execute p_sql;
    exception when others then
        get stacked diagnostics v_code = returned_sqlstate, v_message = message_text;
        raise notice '# % : erreur inattendue % « % »', p_description, v_code, v_message;
        return public.ok(false, p_description);
    end;
    return public.ok(true, p_description);
end;
$$;

create or replace function public.finish()
returns setof text language plpgsql as $$
declare
    v_prevu integer;
    v_execute integer;
    v_echecs integer;
begin
    select prevu into v_prevu from public.__tap_plan;
    select count(*), count(*) filter (where not passe) into v_execute, v_echecs from public.__tap;
    if v_echecs > 0 then
        return next '# Looks like you failed ' || v_echecs || ' test(s) of ' || v_execute;
    end if;
    if v_prevu is not null and v_prevu <> v_execute then
        return next '# Looks like you planned ' || v_prevu || ' test(s) but ran ' || v_execute;
    end if;
end;
$$;

grant all on public.__tap, public.__tap_plan to public;
grant usage on all sequences in schema public to public;
