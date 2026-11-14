-- Tags du catalogue et retour prive de l'eleve sur une ressource.
begin;

alter table public.ressource
    add column if not exists tags text[] not null default '{}';

create index if not exists ressource_tags_idx
    on public.ressource using gin (tags);

create table public.feedback_ressource (
    id uuid primary key default gen_random_uuid(),
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    ressource_id uuid not null references public.ressource (id) on delete cascade,
    utile boolean not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (eleve_id, ressource_id)
);
comment on table public.feedback_ressource is
    'Retour prive d''un eleve sur l''utilite d''une ressource du catalogue.';

create index feedback_ressource_owner_idx
    on public.feedback_ressource (eleve_id);

create trigger trg_feedback_ressource_updated_at
    before update on public.feedback_ressource
    for each row execute function public.set_updated_at();

alter table public.feedback_ressource enable row level security;

revoke all on table public.feedback_ressource
    from public, anon, authenticated;
grant select, insert, update, delete
    on table public.feedback_ressource to authenticated;

create policy "feedback_ressource_select" on public.feedback_ressource
    for select to authenticated
    using (public.can_write_own_student_data(eleve_id));
create policy "feedback_ressource_insert" on public.feedback_ressource
    for insert to authenticated
    with check (public.can_write_own_student_data(eleve_id));
create policy "feedback_ressource_update" on public.feedback_ressource
    for update to authenticated
    using (public.can_write_own_student_data(eleve_id))
    with check (public.can_write_own_student_data(eleve_id));
create policy "feedback_ressource_delete" on public.feedback_ressource
    for delete to authenticated
    using (public.can_write_own_student_data(eleve_id));

insert into public.ressource (id, titre, url, categorie, description, tags)
values
    (
        'f1000000-0000-4000-8000-000000000001',
        'Lumni — apprendre et réviser',
        'https://www.lumni.fr/',
        'Révisions',
        'Ressources éducatives gratuites pour apprendre et réviser à son rythme.',
        array['révisions', 'sciences', 'français', 'histoire', 'culture générale']
    ),
    (
        'f1000000-0000-4000-8000-000000000002',
        'FUN MOOC — découvrir des cours en ligne',
        'https://www.fun-mooc.fr/fr/',
        'Cours en ligne',
        'Explorez des cours en ligne ; vérifiez les conditions d’accès et les éventuels frais de chaque cours.',
        array['numérique', 'sciences', 'langues', 'orientation', 'autonomie']
    )
on conflict (id) do update set
    titre = excluded.titre,
    url = excluded.url,
    categorie = excluded.categorie,
    description = excluded.description,
    tags = excluded.tags;

commit;
