-- 0031 : Objectif de moyenne par matiere (AI-5, maitrise et objectifs).
--
-- L'eleve fixe la moyenne qu'il vise dans une matiere ; l'API en deduit la
-- note necessaire au prochain devoir. Prive a l'eleve, comme ses carnets.
-- La matiere doit lui etre visible (referentiel, la sienne ou sa classe).
--
-- Rejouable : if not exists, create or replace, drop ... if exists.
begin;

create table if not exists public.objectif_matiere (
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    moyenne_visee numeric(4, 2) not null check (moyenne_visee >= 0 and moyenne_visee <= 20),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (eleve_id, matiere_id)
);
comment on table public.objectif_matiere is
    'Moyenne visee par un eleve dans une matiere (sur 20).';

drop trigger if exists trg_objectif_matiere_updated_at on public.objectif_matiere;
create trigger trg_objectif_matiere_updated_at before update on public.objectif_matiere
    for each row execute function public.set_updated_at();

alter table public.objectif_matiere enable row level security;
revoke all on table public.objectif_matiere from public, anon, authenticated;
grant select, delete on table public.objectif_matiere to authenticated;
grant insert (eleve_id, matiere_id, moyenne_visee) on table public.objectif_matiere to authenticated;
grant update (moyenne_visee) on table public.objectif_matiere to authenticated;

drop policy if exists objectif_matiere_select on public.objectif_matiere;
drop policy if exists objectif_matiere_insert on public.objectif_matiere;
drop policy if exists objectif_matiere_update on public.objectif_matiere;
drop policy if exists objectif_matiere_delete on public.objectif_matiere;

create policy objectif_matiere_select on public.objectif_matiere for select to authenticated
    using (eleve_id = public.current_eleve_id());
-- La sous-requete sur matiere passe par la RLS de l'eleve : seule une
-- matiere qu'il peut lire est acceptee.
create policy objectif_matiere_insert on public.objectif_matiere for insert to authenticated
    with check (
        eleve_id = public.current_eleve_id()
        and exists (select 1 from public.matiere m where m.id = matiere_id)
    );
create policy objectif_matiere_update on public.objectif_matiere for update to authenticated
    using (eleve_id = public.current_eleve_id())
    with check (eleve_id = public.current_eleve_id());
create policy objectif_matiere_delete on public.objectif_matiere for delete to authenticated
    using (eleve_id = public.current_eleve_id());

commit;
