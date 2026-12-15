-- Durcit les RPC parent: consentement et revocation sur un lien precis.
begin;

drop function if exists public.activer_lien_parent(uuid);

create or replace function public.lister_demandes_parent_eleve()
returns table (
    utilisateur_parent_id uuid,
    nom text,
    prenom text,
    email text,
    lien text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Cette operation est reservee aux eleves.' using errcode = '42501';
    end if;

    select e.id into v_eleve_id
    from public.eleve e
    where e.utilisateur_id = auth.uid();

    if v_eleve_id is null then
        raise exception 'Profil eleve introuvable.' using errcode = '42501';
    end if;

    return query
    select u.id, u.nom, u.prenom, u.email, p.lien
    from public.parent p
    join public.utilisateur u on u.id = p.utilisateur_id
    where p.eleve_id = v_eleve_id
      and p.statut = 'en_attente';
end;
$$;

create or replace function public.activer_lien_parent(
    p_eleve_id uuid,
    p_utilisateur_parent_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_proprietaire boolean;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Seul l eleve peut accepter le lien parent.' using errcode = '42501';
    end if;

    select exists (
        select 1
        from public.eleve e
        where e.id = p_eleve_id
          and e.utilisateur_id = auth.uid()
    ) into v_eleve_proprietaire;

    if not v_eleve_proprietaire then
        raise exception 'Eleve introuvable.' using errcode = '42501';
    end if;

    update public.parent
    set statut = 'actif',
        consenti_le = now(),
        revoque_le = null,
        updated_at = now()
    where eleve_id = p_eleve_id
      and utilisateur_id = p_utilisateur_parent_id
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
      and statut = 'actif'
      and (v_eleve_proprietaire or utilisateur_id = auth.uid());

    return found;
end;
$$;

revoke all on function public.lister_demandes_parent_eleve() from public, anon;
revoke all on function public.activer_lien_parent(uuid, uuid) from public, anon;
revoke all on function public.revoquer_lien_parent(uuid) from public, anon;
grant execute on function public.lister_demandes_parent_eleve() to authenticated;
grant execute on function public.activer_lien_parent(uuid, uuid) to authenticated;
grant execute on function public.revoquer_lien_parent(uuid) to authenticated;

commit;
