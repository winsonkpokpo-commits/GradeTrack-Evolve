-- Phase 8: consentement explicite des liens parent-eleve.
begin;

alter table public.parent
    add column if not exists statut text,
    add column if not exists consenti_le timestamptz,
    add column if not exists revoque_le timestamptz;

update public.parent
set statut = 'en_attente'
where statut is null;

alter table public.parent
    alter column statut set default 'en_attente',
    alter column statut set not null;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'parent_statut_check'
          and conrelid = 'public.parent'::regclass
    ) then
        alter table public.parent
            add constraint parent_statut_check
            check (statut in ('en_attente', 'actif', 'revoque'));
    end if;
end;
$$;

alter table public.parent drop constraint if exists parent_consentement_coherent;
alter table public.parent
    add constraint parent_consentement_coherent check (
        (statut = 'actif' and consenti_le is not null and revoque_le is null)
        or (statut = 'revoque' and revoque_le is not null)
        or (statut = 'en_attente' and consenti_le is null and revoque_le is null)
    );

create or replace function public.is_parent_of_student(p_eleve_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.current_user_role() = 'parent'
        and exists (
            select 1
            from public.parent p
            where p.utilisateur_id = auth.uid()
              and p.eleve_id = p_eleve_id
              and p.statut = 'actif'
        );
$$;

create or replace function public.lister_eleves_parent()
returns table (
    eleve_id uuid,
    utilisateur_id uuid,
    nom text,
    prenom text,
    email text,
    lien text,
    consenti_le timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if public.current_user_role() <> 'parent' then
        raise exception 'Cette operation est reservee aux parents.' using errcode = '42501';
    end if;

    return query
    select
        e.id,
        u.id,
        u.nom,
        u.prenom,
        u.email,
        p.lien,
        p.consenti_le
    from public.parent p
    join public.eleve e on e.id = p.eleve_id
    join public.utilisateur u on u.id = e.utilisateur_id
    where p.utilisateur_id = auth.uid()
      and p.statut = 'actif';
end;
$$;

create or replace function public.activer_lien_parent(p_eleve_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_parent_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Seul l eleve peut accepter le lien parent.' using errcode = '42501';
    end if;

    select e.id into v_parent_id
    from public.eleve e
    where e.utilisateur_id = auth.uid()
      and e.id = p_eleve_id;

    if v_parent_id is null then
        raise exception 'Eleve introuvable.' using errcode = '42501';
    end if;

    update public.parent
    set statut = 'actif',
        consenti_le = now(),
        revoque_le = null,
        updated_at = now()
    where eleve_id = p_eleve_id
      and statut = 'en_attente';

    return found;
end;
$$;

create or replace function public.revoquer_lien_parent(p_eleve_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_proprietaire boolean;
    v_parent_demandeur boolean;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    select exists (
        select 1
        from public.eleve e
        where e.id = p_eleve_id
          and e.utilisateur_id = auth.uid()
    ) into v_eleve_proprietaire;

    select exists (
        select 1
        from public.parent p
        where p.eleve_id = p_eleve_id
          and p.utilisateur_id = auth.uid()
          and p.statut = 'actif'
    ) into v_parent_demandeur;

    if not v_eleve_proprietaire and not v_parent_demandeur then
        raise exception 'Lien parent-eleve introuvable.' using errcode = '42501';
    end if;

    update public.parent
    set statut = 'revoque',
        revoque_le = now(),
        consenti_le = null,
        updated_at = now()
    where eleve_id = p_eleve_id
      and statut = 'actif';

    return found;
end;
$$;

revoke all on function public.lister_eleves_parent() from public, anon;
revoke all on function public.activer_lien_parent(uuid) from public, anon;
revoke all on function public.revoquer_lien_parent(uuid) from public, anon;
grant execute on function public.lister_eleves_parent() to authenticated;
grant execute on function public.activer_lien_parent(uuid) to authenticated;
grant execute on function public.revoquer_lien_parent(uuid) to authenticated;

commit;
