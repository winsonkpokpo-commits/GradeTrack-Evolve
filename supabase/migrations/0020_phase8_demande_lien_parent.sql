-- Invitations Parent par l'eleve et activation apres connexion Google verifiee.
begin;

-- Le profil applicatif est la source de verite pour le role; les JWT existants
-- peuvent contenir une ancienne valeur de role jusqu'a leur renouvellement.
create or replace function public.current_user_role()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_role text;
begin
    select u.role::text
    into v_role
    from public.utilisateur u
    where u.id = auth.uid();

    return coalesce(v_role, auth.jwt() -> 'app_metadata' ->> 'role', '');
end;
$$;

create table public.invitation_parent (
    id uuid primary key default gen_random_uuid(),
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    email_parent text not null,
    lien text not null check (lien in ('pere', 'mere', 'tuteur', 'autre')),
    statut text not null default 'en_attente'
        check (statut in ('en_attente', 'consommee', 'expiree', 'annulee')),
    expire_le timestamptz not null default (now() + interval '30 days'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index invitation_parent_pending_unique
    on public.invitation_parent (eleve_id, lower(email_parent))
    where statut = 'en_attente';

create index invitation_parent_email_pending_idx
    on public.invitation_parent (lower(email_parent), expire_le)
    where statut = 'en_attente';

alter table public.invitation_parent enable row level security;
revoke all on table public.invitation_parent from public, anon, authenticated;

-- Les liens Parent ne sont modifiables que par les RPC qui appliquent le
-- consentement explicite et conservent l'historique de revocation.
drop policy if exists "parent_insert" on public.parent;
drop policy if exists "parent_update" on public.parent;
drop policy if exists "parent_delete" on public.parent;

create or replace function public.creer_demande_lien_parent(
    p_parent_email text,
    p_lien text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid;
    v_email_eleve text;
    v_email_parent text;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Cette operation est reservee aux eleves.' using errcode = '42501';
    end if;
    if p_parent_email is null
       or p_parent_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
       or p_lien is null
       or p_lien not in ('pere', 'mere', 'tuteur', 'autre')
    then
        raise exception 'Adresse e-mail ou lien familial invalide.'
            using errcode = '22023';
    end if;

    select e.id, lower(btrim(u.email))
    into v_eleve_id, v_email_eleve
    from public.eleve e
    join public.utilisateur u on u.id = e.utilisateur_id
    where e.utilisateur_id = auth.uid();

    if v_eleve_id is null then
        raise exception 'Profil eleve introuvable.' using errcode = '42501';
    end if;

    v_email_parent := lower(btrim(p_parent_email));
    if v_email_parent = v_email_eleve then
        raise exception 'Utilisez une autre adresse e-mail que celle de votre compte.'
            using errcode = '22023';
    end if;

    update public.invitation_parent
    set statut = 'expiree',
        updated_at = now()
    where eleve_id = v_eleve_id
      and lower(email_parent) = v_email_parent
      and statut = 'en_attente'
      and expire_le <= now();

    if exists (
        select 1
        from public.utilisateur u
        join public.parent p
          on p.utilisateur_id = u.id
         and p.eleve_id = v_eleve_id
        where lower(btrim(u.email)) = v_email_parent
    ) then
        return;
    end if;

    insert into public.invitation_parent (eleve_id, email_parent, lien, expire_le)
    values (v_eleve_id, v_email_parent, p_lien, now() + interval '30 days')
    on conflict (eleve_id, (lower(email_parent)))
        where (statut = 'en_attente')
    do update set
        lien = excluded.lien,
        expire_le = excluded.expire_le,
        updated_at = now();
end;
$$;

create or replace function public.lister_invitations_parent_a_reclamer()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_email text;
    v_role text;
    v_provider_google boolean;
    v_nombre integer;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    select lower(btrim(au.email)),
           u.role::text,
           coalesce(au.raw_app_meta_data ->> 'provider' = 'google', false)
             or coalesce((au.raw_app_meta_data -> 'providers') ? 'google', false)
    into v_email, v_role, v_provider_google
    from auth.users au
    join public.utilisateur u on u.id = au.id
    where au.id = auth.uid()
      and au.email_confirmed_at is not null;

    if v_email is null or not v_provider_google then
        return 0;
    end if;
    if v_role not in ('eleve', 'parent') then
        return 0;
    end if;

    select count(*)::integer into v_nombre
    from public.invitation_parent i
    where lower(i.email_parent) = v_email
      and i.statut = 'en_attente'
      and i.expire_le > now()
      and not exists (
          select 1
          from public.parent p
          where p.eleve_id = i.eleve_id
            and p.utilisateur_id = auth.uid()
      );

    return v_nombre;
end;
$$;

create or replace function public.reclamer_invitations_parent()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_email text;
    v_role text;
    v_provider_google boolean;
    v_nombre integer;
    v_eleve_id uuid;
    v_classe_id uuid;
    v_activite_reelle boolean;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    select lower(btrim(au.email)),
           u.role::text,
           coalesce(au.raw_app_meta_data ->> 'provider' = 'google', false)
             or coalesce((au.raw_app_meta_data -> 'providers') ? 'google', false)
    into v_email, v_role, v_provider_google
    from auth.users au
    join public.utilisateur u on u.id = au.id
    where au.id = auth.uid()
      and au.email_confirmed_at is not null;

    if v_email is null or not v_provider_google then
        raise exception 'Connectez-vous avec une adresse Google verifiee.'
            using errcode = '42501';
    end if;
    if v_role not in ('eleve', 'parent') then
        raise exception 'Ce compte ne peut pas devenir Parent.' using errcode = '42501';
    end if;

    perform 1
    from public.invitation_parent i
    where lower(i.email_parent) = v_email
      and i.statut = 'en_attente'
      and i.expire_le > now()
      and not exists (
          select 1
          from public.parent p
          where p.eleve_id = i.eleve_id
            and p.utilisateur_id = auth.uid()
      )
    for update;

    get diagnostics v_nombre = row_count;
    if v_nombre = 0 then
        return 0;
    end if;

    perform 1
    from public.utilisateur u
    where u.id = auth.uid()
    for update;

    select u.role::text
    into v_role
    from public.utilisateur u
    where u.id = auth.uid();

    if v_role not in ('eleve', 'parent') then
        raise exception 'Ce compte ne peut pas devenir Parent.' using errcode = '42501';
    end if;

    if v_role = 'eleve' then
        select e.id, e.classe_id
        into v_eleve_id, v_classe_id
        from public.eleve e
        where e.utilisateur_id = auth.uid()
        for update;

        if v_eleve_id is null then
            raise exception using
                errcode = 'PT001',
                message = 'Ce profil Eleve ne peut pas etre converti. Utilisez une adresse e-mail distincte pour le compte Parent.',
                detail = 'parent_conversion_requires_distinct_email';
        end if;

        if v_classe_id is not null then
            perform 1
            from public.classe c
            where c.id = v_classe_id
            for update;
        end if;

        select
            exists (
                select 1
                from public.note n
                where n.eleve_id = v_eleve_id
            )
            or exists (
                select 1
                from public.trimestre t
                where t.eleve_id = v_eleve_id
                   or (v_classe_id is not null and t.classe_id = v_classe_id)
            )
            or exists (
                select 1
                from public.liaison_eleve_etablissement lee
                where lee.eleve_id = v_eleve_id
            )
        into v_activite_reelle;

        if v_activite_reelle then
            raise exception using
                errcode = 'PT001',
                message = 'Ce compte Eleve contient deja des donnees scolaires. Utilisez une adresse e-mail distincte pour le compte Parent.',
                detail = 'parent_conversion_requires_distinct_email';
        end if;

        update public.utilisateur
        set role = 'parent'::public.role_utilisateur,
            updated_at = now()
        where id = auth.uid()
          and role = 'eleve'::public.role_utilisateur;
    end if;

    insert into public.parent (utilisateur_id, eleve_id, lien, statut)
    select auth.uid(), i.eleve_id, i.lien, 'en_attente'
    from public.invitation_parent i
    where lower(i.email_parent) = v_email
      and i.statut = 'en_attente'
      and i.expire_le > now()
      and not exists (
          select 1
          from public.parent p
          where p.eleve_id = i.eleve_id
            and p.utilisateur_id = auth.uid()
      )
    on conflict (utilisateur_id, eleve_id) do nothing;

    update public.invitation_parent
    set statut = 'consommee',
        updated_at = now()
    where lower(email_parent) = v_email
      and statut = 'en_attente'
      and expire_le > now();

    return v_nombre;
end;
$$;

revoke all on function public.creer_demande_lien_parent(text, text) from public, anon;
revoke all on function public.lister_invitations_parent_a_reclamer() from public, anon;
revoke all on function public.reclamer_invitations_parent() from public, anon;
grant execute on function public.creer_demande_lien_parent(text, text) to authenticated;
grant execute on function public.lister_invitations_parent_a_reclamer() to authenticated;
grant execute on function public.reclamer_invitations_parent() to authenticated;

commit;
