-- =============================================================================
-- 0060 — Vrais exercices d'un cours, préparés et vérifiés par l'IA
--
-- Un exercice a un énoncé et des questions, chacune avec ses indices, son corrigé et son
-- résultat. Il est enregistré : le refaire ne consomme pas d'IA. Il part avec sa source,
-- donc avec le carnet et avec le compte. Privé : seul l'élève le lit et le modifie.
-- Rejouable.
-- =============================================================================
begin;

create table if not exists public.exercice (
    id uuid primary key default gen_random_uuid(),
    source_id uuid not null,
    eleve_id uuid not null,
    niveau text not null,
    titre text not null,
    enonce text not null,
    questions jsonb not null,
    -- Dernier bilan : donné par l'élève, ou par la correction de sa réponse. Null : pas encore fait.
    bilan text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint exercice_niveau check (niveau in ('bases', 'consolider', 'approfondir')),
    constraint exercice_bilan check (bilan in ('reussi', 'a_refaire')),
    constraint exercice_titre check (char_length(titre) between 1 and 200),
    constraint exercice_enonce check (char_length(enonce) between 1 and 4000),
    constraint exercice_questions check (
        case when jsonb_typeof(questions) = 'array' then jsonb_array_length(questions) between 1 and 8 else false end
    ),
    constraint exercice_taille check (octet_length(questions::text) <= 40000),
    constraint exercice_source_fkey foreign key (source_id, eleve_id)
        references public.carnet_source (id, eleve_id) on delete cascade
);
comment on table public.exercice is
    'Exercice d''un cours : enonce, questions, indices et corrige verifie, prepares par l''IA.';

create index if not exists exercice_source_idx on public.exercice (source_id, eleve_id);
create index if not exists exercice_eleve_idx on public.exercice (eleve_id);

drop trigger if exists trg_exercice_updated_at on public.exercice;
create trigger trg_exercice_updated_at before update on public.exercice
    for each row execute function public.set_updated_at();

create or replace function public.verifier_limites_exercice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if (select count(*) from public.exercice e where e.source_id = new.source_id) >= 30 then
        raise exception 'Limite de 30 exercices par cours atteinte.'
            using errcode = 'PT413', detail = 'exercice_limit_reached';
    end if;
    if (select count(*) from public.exercice e where e.eleve_id = new.eleve_id) >= 300 then
        raise exception 'Limite de 300 exercices atteinte.'
            using errcode = 'PT413', detail = 'exercice_total_limit_reached';
    end if;
    return new;
end;
$$;
revoke all on function public.verifier_limites_exercice() from public, anon, authenticated;

drop trigger if exists trg_exercice_limites on public.exercice;
create trigger trg_exercice_limites before insert on public.exercice
    for each row execute function public.verifier_limites_exercice();

alter table public.exercice enable row level security;
revoke all on table public.exercice from public, anon, authenticated;
grant select, delete on table public.exercice to authenticated;
grant insert (source_id, eleve_id, niveau, titre, enonce, questions) on table public.exercice to authenticated;
-- L'énoncé et le corrigé vérifiés ne se modifient pas.
grant update (bilan) on table public.exercice to authenticated;

drop policy if exists exercice_select on public.exercice;
create policy exercice_select on public.exercice for select to authenticated
    using (eleve_id = public.current_eleve_id());
drop policy if exists exercice_insert on public.exercice;
create policy exercice_insert on public.exercice for insert to authenticated
    with check (eleve_id = public.current_eleve_id());
drop policy if exists exercice_update on public.exercice;
create policy exercice_update on public.exercice for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
drop policy if exists exercice_delete on public.exercice;
create policy exercice_delete on public.exercice for delete to authenticated
    using (eleve_id = public.current_eleve_id());

notify pgrst, 'reload schema';

commit;
