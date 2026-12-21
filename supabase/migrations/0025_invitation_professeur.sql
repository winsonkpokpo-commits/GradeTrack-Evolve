-- 0025 : un compte ne devient professeur qu'en acceptant une invitation.
--
-- Decision produit (2026-12-21) : l'etablissement invite, la personne accepte.
--  * ajouter_professeur_classe : point d'entree unique pour l'admin.
--      - deja professeur de cet etablissement, ou admin de cet etablissement :
--        affectation directe a la classe (assigner_professeur_classe, 0024) ;
--      - sinon : invitation par e-mail, que le compte existe ou non (la reponse
--        ne revele pas l'existence d'un compte).
--  * accepter_invitation_professeur : par le titulaire de l'adresse verifiee.
--      Un compte eleve n'est converti que s'il est vierge (aucune note, periode,
--      liaison scolaire ni lien parent) ; sinon PT409 (HTTP 409) : utiliser une
--      adresse distincte. Un parent ou un admin d'un autre etablissement doit
--      aussi utiliser une adresse distincte.
--  * refuser / annuler / lister les invitations.
--
-- Rejouable : if not exists, create or replace, drop ... if exists.
begin;

create table if not exists public.invitation_professeur (
    id uuid primary key default gen_random_uuid(),
    etablissement_id uuid not null,
    classe_id uuid not null,
    email_invite text not null
        check (
            email_invite = lower(btrim(email_invite))
            and char_length(email_invite) between 3 and 320
            and position('@' in email_invite) > 1
        ),
    specialite text check (specialite is null or char_length(specialite) <= 120),
    statut text not null default 'en_attente'
        check (statut in ('en_attente', 'acceptee', 'refusee', 'annulee')),
    expire_le timestamptz not null default (now() + interval '14 days'),
    cree_par_utilisateur_id uuid not null references public.utilisateur (id),
    acceptee_par_utilisateur_id uuid references public.utilisateur (id),
    decidee_le timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint invitation_professeur_classe_fk
        foreign key (classe_id, etablissement_id)
        references public.classe (id, etablissement_id) on delete cascade,
    constraint invitation_professeur_decision_coherente check (
        (statut = 'en_attente' and decidee_le is null and acceptee_par_utilisateur_id is null)
        or (statut = 'acceptee' and decidee_le is not null and acceptee_par_utilisateur_id is not null)
        or (statut in ('refusee', 'annulee') and decidee_le is not null and acceptee_par_utilisateur_id is null)
    )
);
comment on table public.invitation_professeur is
    'Invitation a enseigner dans une classe ; le compte ne devient professeur qu''apres acceptation.';

create unique index if not exists invitation_professeur_en_attente_unique
    on public.invitation_professeur (classe_id, email_invite)
    where statut = 'en_attente';
create index if not exists invitation_professeur_email_idx
    on public.invitation_professeur (email_invite, statut, expire_le);

drop trigger if exists trg_invitation_professeur_updated_at on public.invitation_professeur;
create trigger trg_invitation_professeur_updated_at
    before update on public.invitation_professeur
    for each row execute function public.set_updated_at();

-- Aucun acces direct : tout passe par les RPC ci-dessous.
alter table public.invitation_professeur enable row level security;
revoke all on table public.invitation_professeur from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin : ajouter un professeur a une classe (affectation ou invitation)
-- ---------------------------------------------------------------------------
create or replace function public.ajouter_professeur_classe(
    p_classe_id uuid,
    p_email text,
    p_specialite text default null
)
returns table (resultat text, professeur_id uuid, invitation_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_etablissement_id uuid;
    v_email text;
    v_user_id uuid;
    v_specialite text;
    v_invitation_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    select c.etablissement_id into v_etablissement_id
      from public.classe c
     where c.id = p_classe_id;
    if not found then
        raise exception 'Classe introuvable.' using errcode = 'P0002';
    end if;
    if not public.is_establishment_admin(v_etablissement_id) then
        raise exception 'Seul un administrateur de l''etablissement peut ajouter un professeur.'
            using errcode = '42501';
    end if;

    v_email := lower(btrim(coalesce(p_email, '')));
    if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
       or char_length(v_email) > 320 then
        raise exception 'Adresse e-mail invalide.' using errcode = '22023';
    end if;
    v_specialite := nullif(btrim(coalesce(p_specialite, '')), '');
    if v_specialite is not null and char_length(v_specialite) > 120 then
        raise exception 'Specialite trop longue.' using errcode = '22023';
    end if;

    select u.id into v_user_id
      from public.utilisateur u
     where lower(u.email) = v_email;

    -- Deja membre de l'equipe : affectation directe.
    if v_user_id is not null and (
        exists (
            select 1 from public.professeur p
            where p.utilisateur_id = v_user_id
              and p.etablissement_id = v_etablissement_id
        )
        or exists (
            select 1 from public.admin_etablissement_membre m
            where m.etablissement_id = v_etablissement_id
              and m.utilisateur_id = v_user_id
              and m.statut = 'actif'
        )
        or exists (
            select 1 from public.etablissement e
            where e.id = v_etablissement_id
              and e.admin_utilisateur_id = v_user_id
        )
    ) then
        return query
        select 'affecte'::text,
               public.assigner_professeur_classe(p_classe_id, v_email, v_specialite),
               null::uuid;
        return;
    end if;

    insert into public.invitation_professeur (
        etablissement_id, classe_id, email_invite, specialite, cree_par_utilisateur_id
    )
    values (v_etablissement_id, p_classe_id, v_email, v_specialite, auth.uid())
    on conflict (classe_id, email_invite) where statut = 'en_attente'
    do update set
        specialite = coalesce(excluded.specialite, public.invitation_professeur.specialite),
        expire_le = now() + interval '14 days'
    returning id into v_invitation_id;

    return query select 'invite'::text, null::uuid, v_invitation_id;
end;
$$;

create or replace function public.lister_invitations_professeur_classe(p_classe_id uuid)
returns table (
    id uuid,
    email_invite text,
    specialite text,
    expire_le timestamptz,
    created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_etablissement_id uuid;
begin
    select c.etablissement_id into v_etablissement_id
      from public.classe c where c.id = p_classe_id;
    if v_etablissement_id is null
       or not public.is_establishment_admin(v_etablissement_id) then
        raise exception 'Gestion de cette classe non autorisee.' using errcode = '42501';
    end if;

    return query
    select i.id, i.email_invite, i.specialite, i.expire_le, i.created_at
      from public.invitation_professeur i
     where i.classe_id = p_classe_id
       and i.statut = 'en_attente'
       and i.expire_le > now()
     order by i.created_at desc;
end;
$$;

create or replace function public.annuler_invitation_professeur(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_etablissement_id uuid;
begin
    select i.etablissement_id into v_etablissement_id
      from public.invitation_professeur i
     where i.id = p_invitation_id
       and i.statut = 'en_attente'
     for update;
    if not found then
        raise exception 'Invitation en attente introuvable.' using errcode = 'P0002';
    end if;
    if not public.is_establishment_admin(v_etablissement_id) then
        raise exception 'Seul un administrateur de l''etablissement peut annuler l''invitation.'
            using errcode = '42501';
    end if;

    update public.invitation_professeur
       set statut = 'annulee', decidee_le = now()
     where id = p_invitation_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Personne invitee : lister, accepter, refuser
-- ---------------------------------------------------------------------------
create or replace function public.lister_invitations_professeur_recues()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    classe_id uuid,
    classe_nom text,
    specialite text,
    expire_le timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select i.id, i.etablissement_id, e.nom, i.classe_id, c.nom, i.specialite, i.expire_le
      from public.invitation_professeur i
      join public.etablissement e on e.id = i.etablissement_id
      join public.classe c on c.id = i.classe_id
     where auth.uid() is not null
       and i.email_invite = public.current_verified_email()
       and i.statut = 'en_attente'
       and i.expire_le > now()
     order by i.created_at;
$$;

create or replace function public.accepter_invitation_professeur(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_invitation public.invitation_professeur%rowtype;
    v_email text;
    v_role text;
    v_eleve_id uuid;
    v_professeur public.professeur%rowtype;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    v_email := public.current_verified_email();
    if v_email is null then
        raise exception 'Une adresse e-mail verifiee est requise.' using errcode = '42501';
    end if;

    select i.* into v_invitation
      from public.invitation_professeur i
     where i.id = p_invitation_id
     for update;
    if not found or v_invitation.email_invite <> v_email then
        raise exception 'Invitation introuvable.' using errcode = 'P0002';
    end if;
    if v_invitation.statut <> 'en_attente' or v_invitation.expire_le <= now() then
        raise exception 'Cette invitation n''est plus disponible.' using errcode = '55000';
    end if;

    perform 1 from public.utilisateur u where u.id = auth.uid() for update;
    select u.role::text into v_role from public.utilisateur u where u.id = auth.uid();

    select p.* into v_professeur
      from public.professeur p
     where p.utilisateur_id = auth.uid()
     for update;

    if v_professeur.id is not null then
        if v_professeur.etablissement_id <> v_invitation.etablissement_id then
            raise exception using
                errcode = 'PT409',
                message = 'Ce compte enseigne deja dans un autre etablissement. Utilisez une adresse e-mail distincte.',
                detail = 'teacher_conversion_requires_distinct_email';
        end if;
    elsif v_role = 'admin_etablissement' then
        if not exists (
            select 1 from public.admin_etablissement_membre m
            where m.etablissement_id = v_invitation.etablissement_id
              and m.utilisateur_id = auth.uid()
              and m.statut = 'actif'
        ) and not exists (
            select 1 from public.etablissement e
            where e.id = v_invitation.etablissement_id
              and e.admin_utilisateur_id = auth.uid()
        ) then
            raise exception using
                errcode = 'PT409',
                message = 'Ce compte administre un autre etablissement. Utilisez une adresse e-mail distincte.',
                detail = 'teacher_conversion_requires_distinct_email';
        end if;
    elsif v_role = 'eleve' then
        v_eleve_id := public.current_eleve_id();
        if v_eleve_id is not null and (
            exists (select 1 from public.note n where n.eleve_id = v_eleve_id)
            or exists (select 1 from public.trimestre t where t.eleve_id = v_eleve_id)
            or exists (select 1 from public.liaison_eleve_etablissement l where l.eleve_id = v_eleve_id)
            or exists (select 1 from public.parent p where p.eleve_id = v_eleve_id)
        ) then
            raise exception using
                errcode = 'PT409',
                message = 'Ce compte Eleve contient deja des donnees scolaires. Utilisez une adresse e-mail distincte pour le compte Professeur.',
                detail = 'teacher_conversion_requires_distinct_email';
        end if;
        update public.utilisateur
           set role = 'professeur'::public.role_utilisateur
         where id = auth.uid()
           and role = 'eleve'::public.role_utilisateur;
    else
        raise exception using
            errcode = 'PT409',
            message = 'Ce compte ne peut pas devenir Professeur. Utilisez une adresse e-mail distincte.',
            detail = 'teacher_conversion_requires_distinct_email';
    end if;

    if v_professeur.id is null then
        insert into public.professeur (utilisateur_id, etablissement_id, specialite)
        values (auth.uid(), v_invitation.etablissement_id, v_invitation.specialite)
        returning * into v_professeur;
    elsif v_invitation.specialite is not null and v_professeur.specialite is null then
        update public.professeur
           set specialite = v_invitation.specialite
         where id = v_professeur.id;
    end if;

    insert into public.professeur_classe (professeur_id, classe_id, etablissement_id)
    values (v_professeur.id, v_invitation.classe_id, v_invitation.etablissement_id)
    on conflict (professeur_id, classe_id) do nothing;

    update public.invitation_professeur
       set statut = 'acceptee',
           acceptee_par_utilisateur_id = auth.uid(),
           decidee_le = now()
     where id = v_invitation.id;

    return v_professeur.id;
end;
$$;

create or replace function public.refuser_invitation_professeur(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    update public.invitation_professeur
       set statut = 'refusee', decidee_le = now()
     where id = p_invitation_id
       and statut = 'en_attente'
       and email_invite = public.current_verified_email();
    if not found then
        raise exception 'Invitation en attente introuvable.' using errcode = 'P0002';
    end if;
end;
$$;

revoke all on function public.ajouter_professeur_classe(uuid, text, text) from public, anon;
revoke all on function public.lister_invitations_professeur_classe(uuid) from public, anon;
revoke all on function public.annuler_invitation_professeur(uuid) from public, anon;
revoke all on function public.lister_invitations_professeur_recues() from public, anon;
revoke all on function public.accepter_invitation_professeur(uuid) from public, anon;
revoke all on function public.refuser_invitation_professeur(uuid) from public, anon;
grant execute on function public.ajouter_professeur_classe(uuid, text, text) to authenticated;
grant execute on function public.lister_invitations_professeur_classe(uuid) to authenticated;
grant execute on function public.annuler_invitation_professeur(uuid) to authenticated;
grant execute on function public.lister_invitations_professeur_recues() to authenticated;
grant execute on function public.accepter_invitation_professeur(uuid) to authenticated;
grant execute on function public.refuser_invitation_professeur(uuid) to authenticated;

commit;
