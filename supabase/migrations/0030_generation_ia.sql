-- 0030 : Generation automatique de fiches et de questions par l'IA.
--
--  A. origine ('eleve' ou 'ia') sur fiche et question_quiz : l'eleve voit
--     ce qui a ete genere. L'IA ne cree que pour l'eleve qui la sollicite
--     (insertion par l'API avec son jeton, sous RLS).
--  B. usage_ia : nombre de generations par eleve et par jour (jour du Benin).
--     reserver_generation_ia(limite) reserve une generation ou refuse
--     (PT429 ia_quota_reached) ; annuler_generation_ia() la rend si l'IA
--     echoue. Le compteur ne s'ecrit que par ces deux fonctions.
--
-- Rejouable : if not exists, create or replace, drop ... if exists.
begin;

-- ---------------------------------------------------------------------------
-- A. Origine des fiches et des questions
-- ---------------------------------------------------------------------------
alter table public.fiche
    add column if not exists origine text not null default 'eleve';
alter table public.question_quiz
    add column if not exists origine text not null default 'eleve';

do $$
begin
    if not exists (select 1 from pg_catalog.pg_constraint where conname = 'fiche_origine_check') then
        alter table public.fiche
            add constraint fiche_origine_check check (origine in ('eleve', 'ia'));
    end if;
    if not exists (select 1 from pg_catalog.pg_constraint where conname = 'question_quiz_origine_check') then
        alter table public.question_quiz
            add constraint question_quiz_origine_check check (origine in ('eleve', 'ia'));
    end if;
end;
$$;

grant insert (origine) on table public.fiche to authenticated;
grant insert (origine) on table public.question_quiz to authenticated;

-- ---------------------------------------------------------------------------
-- B. Quota quotidien de generations
-- ---------------------------------------------------------------------------
create table if not exists public.usage_ia (
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    jour date not null,
    nb_generations integer not null default 0 check (nb_generations >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (eleve_id, jour)
);
comment on table public.usage_ia is
    'Generations IA par eleve et par jour (jour du Benin), pour le quota.';

drop trigger if exists trg_usage_ia_updated_at on public.usage_ia;
create trigger trg_usage_ia_updated_at before update on public.usage_ia
    for each row execute function public.set_updated_at();

alter table public.usage_ia enable row level security;
revoke all on table public.usage_ia from public, anon, authenticated;
grant select on table public.usage_ia to authenticated;

drop policy if exists usage_ia_select on public.usage_ia;
create policy usage_ia_select on public.usage_ia for select to authenticated
    using (eleve_id = public.current_eleve_id());

-- Reserve une generation pour aujourd'hui ; renvoie le nombre restant.
create or replace function public.reserver_generation_ia(p_limite integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid := public.current_eleve_id();
    v_limite integer := least(greatest(coalesce(p_limite, 0), 0), 50);
    v_nb integer;
begin
    if v_eleve_id is null then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403';
    end if;

    insert into public.usage_ia as u (eleve_id, jour, nb_generations)
    values (v_eleve_id, public.date_benin(), 1)
    on conflict (eleve_id, jour) do update
        set nb_generations = u.nb_generations + 1
        where u.nb_generations < v_limite
    returning u.nb_generations into v_nb;

    -- Aucune ligne renvoyee : le conflit existait et la limite est atteinte.
    if v_nb is null or v_nb > v_limite then
        raise exception 'Limite quotidienne de generations atteinte.'
            using errcode = 'PT429', detail = 'ia_quota_reached';
    end if;
    return v_limite - v_nb;
end;
$$;

revoke all on function public.reserver_generation_ia(integer) from public, anon;
grant execute on function public.reserver_generation_ia(integer) to authenticated;

-- Rend la generation reservee quand l'IA n'a rien produit.
create or replace function public.annuler_generation_ia()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid := public.current_eleve_id();
begin
    if v_eleve_id is null then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403';
    end if;
    update public.usage_ia u
    set nb_generations = u.nb_generations - 1
    where u.eleve_id = v_eleve_id
      and u.jour = public.date_benin()
      and u.nb_generations > 0;
end;
$$;

revoke all on function public.annuler_generation_ia() from public, anon;
grant execute on function public.annuler_generation_ia() to authenticated;

commit;
