-- =============================================================================
-- 0062 — Dates d'examen, séances qui mènent au bon endroit, texte des pages ajoutées
--
-- examen_eleve : un examen noté par l'élève, pour le décompte et le planning. Privé.
-- seance_etude.lien : la page de GradeTrack où faire la séance.
-- completer_lien_carnet : ajoute le texte d'un article à un lien déjà dans un carnet.
-- Rejouable.
-- =============================================================================
begin;

create table if not exists public.examen_eleve (
    id uuid primary key default gen_random_uuid(),
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    titre text not null,
    date_examen date not null,
    -- Null : toutes les matières (examen blanc).
    matiere_id uuid references public.matiere (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint examen_eleve_titre check (char_length(btrim(titre)) between 1 and 80),
    constraint examen_eleve_unique unique (eleve_id, titre, date_examen)
);
comment on table public.examen_eleve is 'Examen note par l''eleve : decompte et planning.';

create index if not exists examen_eleve_date_idx on public.examen_eleve (eleve_id, date_examen);
create index if not exists examen_eleve_matiere_idx on public.examen_eleve (matiere_id);

drop trigger if exists trg_examen_eleve_updated_at on public.examen_eleve;
create trigger trg_examen_eleve_updated_at before update on public.examen_eleve
    for each row execute function public.set_updated_at();

create or replace function public.verifier_examen_eleve()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- La politique RLS n'est verifiee qu'apres ce trigger : rien n'est lu ni efface pour un autre.
    if new.eleve_id is distinct from public.current_eleve_id() then
        raise exception 'Reserve a l''eleve.' using errcode = 'PT403';
    end if;
    -- Les examens passes depuis un mois ne servent plus.
    delete from public.examen_eleve e
     where e.eleve_id = new.eleve_id and e.date_examen < current_date - 30;
    if (select count(*) from public.examen_eleve e where e.eleve_id = new.eleve_id) >= 40 then
        raise exception 'Limite de 40 examens atteinte.'
            using errcode = 'PT413', detail = 'examen_limit_reached';
    end if;
    if new.matiere_id is not null and not exists (
        select 1 from public.matiere m
        where m.id = new.matiere_id and (m.eleve_id is null or m.eleve_id = new.eleve_id)
    ) then
        raise exception 'Matiere inconnue.'
            using errcode = 'PT422', detail = 'carnet_matiere_invalid';
    end if;
    return new;
end;
$$;
revoke all on function public.verifier_examen_eleve() from public, anon, authenticated;

drop trigger if exists trg_examen_eleve_verifier on public.examen_eleve;
create trigger trg_examen_eleve_verifier before insert on public.examen_eleve
    for each row execute function public.verifier_examen_eleve();

alter table public.examen_eleve enable row level security;
revoke all on table public.examen_eleve from public, anon, authenticated;
grant select, delete on table public.examen_eleve to authenticated;
grant insert (eleve_id, titre, date_examen, matiere_id) on table public.examen_eleve to authenticated;

drop policy if exists examen_eleve_select on public.examen_eleve;
create policy examen_eleve_select on public.examen_eleve for select to authenticated
    using (eleve_id = public.current_eleve_id());
drop policy if exists examen_eleve_insert on public.examen_eleve;
create policy examen_eleve_insert on public.examen_eleve for insert to authenticated
    with check (eleve_id = public.current_eleve_id());
drop policy if exists examen_eleve_delete on public.examen_eleve;
create policy examen_eleve_delete on public.examen_eleve for delete to authenticated
    using (eleve_id = public.current_eleve_id());

-- Seulement une page de l'espace eleve, jamais un autre site.
alter table public.seance_etude add column if not exists lien text;
alter table public.seance_etude drop constraint if exists seance_etude_lien;
alter table public.seance_etude add constraint seance_etude_lien
    check (lien ~ '^/dashboard/[A-Za-z0-9/?=&%._~+-]+$' and char_length(lien) <= 300);

create or replace function public.completer_lien_carnet(p_source_id uuid, p_passages text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid := public.current_eleve_id();
    v_source public.carnet_source;
    v_passages text[];
    v_ajout integer;
    v_ordre integer;
begin
    if v_eleve_id is null then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403';
    end if;
    -- Verrouille : deux clics ne doublent pas le texte.
    select * into v_source from public.carnet_source s
     where s.id = p_source_id and s.eleve_id = v_eleve_id and s.type = 'lien'
       for update;
    if not found then
        raise exception 'Lien introuvable.' using errcode = 'PT404';
    end if;

    -- Un passage deja present n'est pas ajoute une deuxieme fois.
    select coalesce(array_agg(btrim(p) order by o), '{}')
      into v_passages
      from unnest(coalesce(p_passages, '{}')) with ordinality as t(p, o)
     where btrim(p) <> ''
       and not exists (
           select 1 from public.carnet_passage c
           where c.source_id = p_source_id and c.texte = btrim(p)
       );
    if cardinality(v_passages) = 0 then
        return;
    end if;
    if cardinality(v_passages) > 2000 or exists (
        select 1 from unnest(v_passages) p where char_length(p) > 4000
    ) then
        raise exception 'Passages trop nombreux ou trop longs.'
            using errcode = 'PT422', detail = 'source_passages_invalid';
    end if;
    select sum(char_length(p)) into v_ajout from unnest(v_passages) p;
    if v_source.nb_caracteres + v_ajout > 300000 then
        raise exception 'Source trop volumineuse (300 000 caracteres au plus).'
            using errcode = 'PT413', detail = 'source_too_large';
    end if;
    if (
        select coalesce(sum(s.nb_caracteres), 0) from public.carnet_source s
        where s.eleve_id = v_eleve_id
    ) + v_ajout > 2000000 then
        raise exception 'Espace des carnets plein (2 000 000 caracteres).'
            using errcode = 'PT413', detail = 'storage_limit_reached';
    end if;

    select coalesce(max(c.ordre), 0) into v_ordre
      from public.carnet_passage c where c.source_id = p_source_id;
    insert into public.carnet_passage (source_id, eleve_id, ordre, texte)
    select p_source_id, v_eleve_id, v_ordre + o::integer, p
      from unnest(v_passages) with ordinality as t(p, o);
    update public.carnet_source set nb_caracteres = nb_caracteres + v_ajout where id = p_source_id;
end;
$$;
revoke all on function public.completer_lien_carnet(uuid, text[]) from public, anon, authenticated;
grant execute on function public.completer_lien_carnet(uuid, text[]) to authenticated;

notify pgrst, 'reload schema';

commit;
