-- Inscription admin par onboarding controle, demandes et approbation par une
-- administration existante. Les droits sur les dossiers eleves restent
-- limites aux liaisons scolaires explicitement acceptees.
begin;

create table public.admin_etablissement_membre (
    id uuid primary key default gen_random_uuid(),
    etablissement_id uuid not null references public.etablissement (id) on delete cascade,
    utilisateur_id uuid not null references public.utilisateur (id) on delete cascade,
    statut text not null default 'actif' check (statut in ('actif', 'revoque')),
    approuve_par_utilisateur_id uuid references public.utilisateur (id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint admin_etablissement_membre_unique unique (etablissement_id, utilisateur_id)
);

create table public.demande_admin_etablissement (
    id uuid primary key default gen_random_uuid(),
    etablissement_id uuid not null references public.etablissement (id) on delete cascade,
    utilisateur_id uuid not null references public.utilisateur (id) on delete cascade,
    statut text not null default 'en_attente'
        check (statut in ('en_attente', 'acceptee', 'refusee')),
    decidee_par_utilisateur_id uuid references public.utilisateur (id),
    decidee_le timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint demande_admin_decision_coherente check (
        (statut = 'en_attente' and decidee_par_utilisateur_id is null and decidee_le is null)
        or (statut <> 'en_attente' and decidee_par_utilisateur_id is not null and decidee_le is not null)
    )
);

create unique index demande_admin_en_attente_unique
    on public.demande_admin_etablissement (etablissement_id, utilisateur_id)
    where statut = 'en_attente';

create table public.admin_etablissement_onboarding (
    utilisateur_id uuid primary key references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create trigger trg_admin_etablissement_membre_updated_at
    before update on public.admin_etablissement_membre
    for each row execute function public.set_updated_at();
create trigger trg_demande_admin_etablissement_updated_at
    before update on public.demande_admin_etablissement
    for each row execute function public.set_updated_at();
create trigger trg_admin_etablissement_onboarding_updated_at
    before update on public.admin_etablissement_onboarding
    for each row execute function public.set_updated_at();

alter table public.admin_etablissement_membre enable row level security;
alter table public.demande_admin_etablissement enable row level security;
alter table public.admin_etablissement_onboarding enable row level security;
revoke all on table
    public.admin_etablissement_membre,
    public.demande_admin_etablissement,
    public.admin_etablissement_onboarding
from public, anon, authenticated;

insert into public.admin_etablissement_membre (
    etablissement_id, utilisateur_id, approuve_par_utilisateur_id
)
select e.id, e.admin_utilisateur_id, e.admin_utilisateur_id
from public.etablissement e
where e.admin_utilisateur_id is not null
on conflict (etablissement_id, utilisateur_id) do nothing;

create or replace function public.current_staff_etablissement_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
    select e.id
    from public.etablissement e
    where e.admin_utilisateur_id = auth.uid()
    union
    select m.etablissement_id
    from public.admin_etablissement_membre m
    where m.utilisateur_id = auth.uid()
      and m.statut = 'actif'
    union
    select p.etablissement_id
    from public.professeur p
    where p.utilisateur_id = auth.uid()
$$;

create or replace function public.is_establishment_admin(p_etablissement_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_admin_systeme()
        or exists (
            select 1
            from public.etablissement e
            where e.id = p_etablissement_id
              and e.admin_utilisateur_id = auth.uid()
        )
        or exists (
            select 1
            from public.admin_etablissement_membre m
            where m.etablissement_id = p_etablissement_id
              and m.utilisateur_id = auth.uid()
              and m.statut = 'actif'
        );
$$;

create or replace function public.can_manage_class(p_classe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_admin_systeme()
        or exists (
            select 1
            from public.classe c
            where c.id = p_classe_id
              and public.is_establishment_admin(c.etablissement_id)
        )
        or exists (
            select 1
            from public.professeur_classe pc
            join public.professeur p
              on p.id = pc.professeur_id
             and p.etablissement_id = pc.etablissement_id
            where pc.classe_id = p_classe_id
              and p.utilisateur_id = auth.uid()
        );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.utilisateur (id, email, nom, prenom, role)
    values (
        new.id,
        new.email,
        coalesce(new.raw_user_meta_data ->> 'nom', ''),
        coalesce(new.raw_user_meta_data ->> 'prenom', ''),
        'eleve'::public.role_utilisateur
    );

    insert into public.eleve (utilisateur_id)
    values (new.id);

    if new.raw_user_meta_data ->> 'type_compte' = 'admin_etablissement' then
        insert into public.admin_etablissement_onboarding (utilisateur_id)
        values (new.id);
    end if;

    return new;
end;
$$;

create or replace function public.finaliser_creation_etablissement(
    p_nom text,
    p_ville text,
    p_type_etablissement text,
    p_nom_classe text,
    p_niveau_classe text,
    p_annee_scolaire text default null
)
returns table (etablissement_id uuid, classe_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_etablissement_id uuid;
    v_classe_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if not exists (
        select 1 from auth.users u
        where u.id = auth.uid()
          and u.email_confirmed_at is not null
    ) then
        raise exception 'Confirmez votre adresse e-mail avant de créer un établissement.'
            using errcode = '42501';
    end if;
    if not exists (
        select 1 from public.admin_etablissement_onboarding o
        where o.utilisateur_id = auth.uid()
    ) then
        raise exception 'Aucune inscription admin en attente.' using errcode = '42501';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Ce compte a déjà un rôle scolaire actif.' using errcode = '42501';
    end if;
    if char_length(btrim(coalesce(p_nom, ''))) not between 2 and 160
       or char_length(btrim(coalesce(p_ville, ''))) not between 2 and 120
       or char_length(btrim(coalesce(p_type_etablissement, ''))) not between 2 and 40
       or char_length(btrim(coalesce(p_nom_classe, ''))) not between 1 and 80
       or char_length(btrim(coalesce(p_niveau_classe, ''))) not between 1 and 80
       or (p_annee_scolaire is not null and char_length(btrim(p_annee_scolaire)) > 20)
    then
        raise exception 'Les informations de l’établissement et de la première classe sont invalides.'
            using errcode = '22023';
    end if;

    insert into public.etablissement (
        nom, ville, type_etablissement, admin_utilisateur_id
    )
    values (
        btrim(p_nom), btrim(p_ville), btrim(p_type_etablissement), auth.uid()
    )
    returning id into v_etablissement_id;

    insert into public.admin_etablissement_membre (
        etablissement_id, utilisateur_id, approuve_par_utilisateur_id
    )
    values (v_etablissement_id, auth.uid(), auth.uid());

    insert into public.classe (
        etablissement_id, nom, niveau, annee_scolaire
    )
    values (
        v_etablissement_id, btrim(p_nom_classe), btrim(p_niveau_classe),
        nullif(btrim(coalesce(p_annee_scolaire, '')), '')
    )
    returning id into v_classe_id;

    update public.utilisateur
       set role = 'admin_etablissement'::public.role_utilisateur
     where id = auth.uid();
    delete from public.admin_etablissement_onboarding
     where utilisateur_id = auth.uid();

    return query select v_etablissement_id, v_classe_id;
end;
$$;

create or replace function public.lister_etablissements_pour_demande(p_recherche text)
returns table (id uuid, nom text, ville text)
language sql
stable
security definer
set search_path = ''
as $$
    select e.id, e.nom, e.ville
    from public.etablissement e
    where auth.uid() is not null
      and exists (
          select 1 from public.admin_etablissement_onboarding o
          where o.utilisateur_id = auth.uid()
      )
      and char_length(btrim(coalesce(p_recherche, ''))) >= 2
      and (e.nom ilike '%' || btrim(p_recherche) || '%'
           or e.ville ilike '%' || btrim(p_recherche) || '%')
    order by e.nom, e.ville
    limit 30
$$;

create or replace function public.demander_acces_admin_etablissement(p_etablissement_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_demande_id uuid;
begin
    if auth.uid() is null
       or not exists (
           select 1 from auth.users u
           where u.id = auth.uid()
             and u.email_confirmed_at is not null
       )
       or not exists (
           select 1 from public.admin_etablissement_onboarding o
           where o.utilisateur_id = auth.uid()
       )
       or public.current_user_role() <> 'eleve'
    then
        raise exception 'Ce compte ne peut pas demander cet accès admin.'
            using errcode = '42501';
    end if;
    if not exists (
        select 1 from public.etablissement e where e.id = p_etablissement_id
    ) then
        raise exception 'Établissement introuvable.' using errcode = 'P0002';
    end if;

    insert into public.demande_admin_etablissement (
        etablissement_id, utilisateur_id
    )
    values (p_etablissement_id, auth.uid())
    on conflict (etablissement_id, utilisateur_id)
        where statut = 'en_attente'
        do nothing;

    select d.id into v_demande_id
    from public.demande_admin_etablissement d
    where d.etablissement_id = p_etablissement_id
      and d.utilisateur_id = auth.uid()
      and d.statut = 'en_attente';

    return v_demande_id;
end;
$$;

create or replace function public.lister_mes_demandes_admin_etablissement()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    ville text,
    statut text,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select d.id, d.etablissement_id, e.nom, e.ville, d.statut, d.created_at
    from public.demande_admin_etablissement d
    join public.etablissement e on e.id = d.etablissement_id
    where d.utilisateur_id = auth.uid()
    order by d.created_at desc
$$;

create or replace function public.lister_demandes_admin_a_traiter()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    utilisateur_id uuid,
    email text,
    nom text,
    prenom text,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select d.id, d.etablissement_id, e.nom, u.id, u.email, u.nom, u.prenom, d.created_at
    from public.demande_admin_etablissement d
    join public.etablissement e on e.id = d.etablissement_id
    join public.utilisateur u on u.id = d.utilisateur_id
    where d.statut = 'en_attente'
      and public.is_establishment_admin(d.etablissement_id)
    order by d.created_at
$$;

create or replace function public.traiter_demande_admin_etablissement(
    p_demande_id uuid,
    p_approuver boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_demande public.demande_admin_etablissement%rowtype;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    select d.* into v_demande
    from public.demande_admin_etablissement d
    where d.id = p_demande_id
      and d.statut = 'en_attente'
    for update;
    if not found then
        raise exception 'Demande admin en attente introuvable.'
            using errcode = 'P0002';
    end if;
    if not public.is_establishment_admin(v_demande.etablissement_id) then
        raise exception 'Seul un admin de cet établissement peut traiter la demande.'
            using errcode = '42501';
    end if;
    if v_demande.utilisateur_id = auth.uid() then
        raise exception 'Vous ne pouvez pas approuver votre propre demande.'
            using errcode = '42501';
    end if;

    update public.demande_admin_etablissement
       set statut = case when p_approuver then 'acceptee' else 'refusee' end,
           decidee_par_utilisateur_id = auth.uid(),
           decidee_le = now()
     where id = p_demande_id;

    if p_approuver then
        insert into public.admin_etablissement_membre (
            etablissement_id, utilisateur_id, approuve_par_utilisateur_id
        )
        values (
            v_demande.etablissement_id,
            v_demande.utilisateur_id,
            auth.uid()
        )
        on conflict (etablissement_id, utilisateur_id)
        do update set statut = 'actif',
                      approuve_par_utilisateur_id = excluded.approuve_par_utilisateur_id;

        update public.utilisateur
           set role = 'admin_etablissement'::public.role_utilisateur
         where id = v_demande.utilisateur_id;
        delete from public.admin_etablissement_onboarding
         where utilisateur_id = v_demande.utilisateur_id;
    end if;
end;
$$;

revoke all on function public.finaliser_creation_etablissement(text, text, text, text, text, text)
    from public, anon;
revoke all on function public.lister_etablissements_pour_demande(text)
    from public, anon;
revoke all on function public.demander_acces_admin_etablissement(uuid)
    from public, anon;
revoke all on function public.lister_mes_demandes_admin_etablissement()
    from public, anon;
revoke all on function public.lister_demandes_admin_a_traiter()
    from public, anon;
revoke all on function public.traiter_demande_admin_etablissement(uuid, boolean)
    from public, anon;
grant execute on function public.finaliser_creation_etablissement(text, text, text, text, text, text)
    to authenticated;
grant execute on function public.lister_etablissements_pour_demande(text)
    to authenticated;
grant execute on function public.demander_acces_admin_etablissement(uuid)
    to authenticated;
grant execute on function public.lister_mes_demandes_admin_etablissement()
    to authenticated;
grant execute on function public.lister_demandes_admin_a_traiter()
    to authenticated;
grant execute on function public.traiter_demande_admin_etablissement(uuid, boolean)
    to authenticated;

commit;
