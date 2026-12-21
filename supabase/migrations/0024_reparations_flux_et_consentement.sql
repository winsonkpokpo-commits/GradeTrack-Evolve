-- 0024 : reparation des flux casses et du consentement (suite de l'audit).
--
--  A. Onboarding admin : 0021/0022 ont retire l'insertion dans
--     admin_etablissement_onboarding, donc finaliser_creation_etablissement
--     echouait toujours (« Aucune inscription admin en attente »). Un trigger
--     dedie sur auth.users enregistre l'intention, a l'inscription e-mail
--     (INSERT) comme au retour Google (UPDATE des metadonnees). L'intention ne
--     donne aucun droit sur des donnees existantes : elle permet seulement de
--     creer un nouvel etablissement ou de demander un acces qu'un admin
--     existant doit approuver. Le compte doit rester « eleve ».
--  B. lister_eleves_classe_scolaire lisait eleve.nom / eleve.prenom (inexistants).
--  C. assigner_professeur_classe inserait professeur.nom (inexistant), utilisait
--     un ON CONFLICT sans contrainte correspondante et convertissait un compte
--     eleve en professeur sans son accord. Desormais : seuls un professeur deja
--     rattache a l'etablissement ou un admin de cet etablissement peuvent etre
--     affectes ; les autres comptes passeront par l'invitation (0025).
--  D. Un parent consenti ne voyait aucune note : branche parent ajoutee.
--  E. Un eleve dont la liaison est terminee lisait encore le referentiel de la
--     classe ; seules ses periodes passees restent lisibles (historique).
--  F. Parent : re-invitation apres revocation, revocation d'un seul parent,
--     liste des parents pour l'eleve, et SQLSTATE PT409 (HTTP 409) au lieu de
--     PT001 (que PostgREST traduisait en statut HTTP 1).
--  G. L'eleve peut mettre fin lui-meme a une liaison scolaire ; nouvelle RPC
--     lister_liaisons_scolaires (le backend lisait eleve.nom, inexistant).
--  H. Coefficients : numeric(3,2) plafonnait a 9.99.
--
-- Rejouable : create or replace, drop ... if exists, on conflict do nothing.
begin;

-- ---------------------------------------------------------------------------
-- A. Intention d'onboarding admin
-- ---------------------------------------------------------------------------
create or replace function public.enregistrer_intention_admin_etablissement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.raw_user_meta_data ->> 'type_compte' is distinct from 'admin_etablissement' then
        return new;
    end if;
    -- Un compte qui a deja un role scolaire (professeur, parent, admin...) ne
    -- repasse pas en onboarding.
    if exists (
        select 1 from public.utilisateur u
        where u.id = new.id
          and u.role <> 'eleve'::public.role_utilisateur
    ) then
        return new;
    end if;

    insert into public.admin_etablissement_onboarding (utilisateur_id)
    values (new.id)
    on conflict (utilisateur_id) do nothing;
    return new;
end;
$$;

revoke all on function public.enregistrer_intention_admin_etablissement()
    from public, anon, authenticated;

-- Le nom trie apres on_auth_user_created : le profil existe deja a l'INSERT.
drop trigger if exists on_auth_user_onboarding_admin on auth.users;
create trigger on_auth_user_onboarding_admin
    after insert or update of raw_user_meta_data on auth.users
    for each row execute function public.enregistrer_intention_admin_etablissement();

-- Rattrapage des comptes crees pendant que le flux etait casse.
insert into public.admin_etablissement_onboarding (utilisateur_id)
select au.id
from auth.users au
join public.utilisateur u on u.id = au.id
where au.raw_user_meta_data ->> 'type_compte' = 'admin_etablissement'
  and u.role = 'eleve'::public.role_utilisateur
on conflict (utilisateur_id) do nothing;

-- ---------------------------------------------------------------------------
-- B. Liste des eleves d'une classe
-- ---------------------------------------------------------------------------
create or replace function public.lister_eleves_classe_scolaire(p_classe_id uuid)
returns table (
    inscription_id uuid,
    liaison_id uuid,
    eleve_id uuid,
    nom text,
    prenom text,
    email text,
    date_debut date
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
    if not public.can_manage_class(p_classe_id) then
        raise exception 'Gestion de cette classe non autorisee.' using errcode = '42501';
    end if;

    return query
    select i.id, i.liaison_id, l.eleve_id, u.nom, u.prenom, u.email, i.date_debut
      from public.inscription_eleve_classe i
      join public.liaison_eleve_etablissement l
        on l.id = i.liaison_id
       and l.etablissement_id = i.etablissement_id
      join public.eleve e on e.id = l.eleve_id
      join public.utilisateur u on u.id = e.utilisateur_id
     where i.classe_id = p_classe_id
       and i.statut = 'actif'
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date)
     order by u.nom, u.prenom, u.email;
end;
$$;

-- ---------------------------------------------------------------------------
-- C. Affectation d'un professeur deja membre (sans conversion de compte)
-- ---------------------------------------------------------------------------
create or replace function public.assigner_professeur_classe(
    p_classe_id uuid,
    p_email text,
    p_specialite text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_etablissement_id uuid;
    v_user public.utilisateur%rowtype;
    v_professeur public.professeur%rowtype;
    v_email text;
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
        raise exception 'Seul un administrateur de l''etablissement peut affecter un professeur.'
            using errcode = '42501';
    end if;

    v_email := lower(btrim(coalesce(p_email, '')));
    if char_length(v_email) < 3 or position('@' in v_email) <= 1 then
        raise exception 'Adresse e-mail invalide.' using errcode = '22023';
    end if;

    select u.* into v_user
      from public.utilisateur u
     where lower(u.email) = v_email;
    if not found then
        raise exception 'Aucun compte utilisateur trouve pour cette adresse e-mail.'
            using errcode = 'P0002';
    end if;

    select p.* into v_professeur
      from public.professeur p
     where p.utilisateur_id = v_user.id
     for update;

    if found then
        if v_professeur.etablissement_id <> v_etablissement_id then
            raise exception 'Ce professeur est rattache a un autre etablissement.'
                using errcode = '42501';
        end if;
        if p_specialite is not null and btrim(p_specialite) <> '' then
            update public.professeur
               set specialite = btrim(p_specialite)
             where id = v_professeur.id;
        end if;
    else
        -- Un admin de cet etablissement peut aussi enseigner. Tout autre compte
        -- (eleve, parent, admin d'un autre etablissement) doit accepter une
        -- invitation : aucune conversion silencieuse.
        if not exists (
            select 1 from public.admin_etablissement_membre m
            where m.etablissement_id = v_etablissement_id
              and m.utilisateur_id = v_user.id
              and m.statut = 'actif'
        ) and not exists (
            select 1 from public.etablissement e
            where e.id = v_etablissement_id
              and e.admin_utilisateur_id = v_user.id
        ) then
            raise exception 'Ce compte n''est pas encore professeur de l''etablissement. Envoyez-lui une invitation.'
                using errcode = '42501';
        end if;

        insert into public.professeur (utilisateur_id, etablissement_id, specialite)
        values (v_user.id, v_etablissement_id, nullif(btrim(coalesce(p_specialite, '')), ''))
        returning * into v_professeur;
    end if;

    insert into public.professeur_classe (professeur_id, classe_id, etablissement_id)
    values (v_professeur.id, p_classe_id, v_etablissement_id)
    on conflict (professeur_id, classe_id) do nothing;

    return v_professeur.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- D. Lecture des notes par un parent consenti
-- ---------------------------------------------------------------------------
create or replace function public.can_read_school_note(
    p_eleve_id uuid,
    p_inscription_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_admin_systeme()
        or public.current_eleve_id() = p_eleve_id
        or public.is_parent_of_student(p_eleve_id)
        or (
            p_inscription_id is not null
            and exists (
                select 1
                from public.inscription_eleve_classe i
                join public.liaison_eleve_etablissement l
                  on l.id = i.liaison_id
                 and l.etablissement_id = i.etablissement_id
                where i.id = p_inscription_id
                  and i.statut = 'actif'
                  and l.statut = 'actif'
                  and (l.date_fin is null or l.date_fin >= current_date)
                  and l.eleve_id = p_eleve_id
                  and public.can_manage_class(i.classe_id)
            )
        );
$$;

-- ---------------------------------------------------------------------------
-- E. Referentiel de classe : eleves actifs seulement, periodes en historique
-- ---------------------------------------------------------------------------
create or replace function public.can_read_school_class(p_classe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.can_manage_class(p_classe_id)
        or exists (
            select 1
            from public.inscription_eleve_classe i
            join public.liaison_eleve_etablissement l
              on l.id = i.liaison_id
             and l.etablissement_id = i.etablissement_id
            where i.classe_id = p_classe_id
              and i.statut = 'actif'
              and l.statut = 'actif'
              and (l.date_fin is null or l.date_fin >= current_date)
              and l.eleve_id = public.current_eleve_id()
        );
$$;

create or replace function public.a_ete_inscrit_classe(p_classe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.inscription_eleve_classe i
        join public.liaison_eleve_etablissement l
          on l.id = i.liaison_id
         and l.etablissement_id = i.etablissement_id
        where i.classe_id = p_classe_id
          and l.eleve_id = public.current_eleve_id()
    );
$$;
revoke all on function public.a_ete_inscrit_classe(uuid) from public, anon;
grant execute on function public.a_ete_inscrit_classe(uuid) to authenticated;

-- Les periodes restent lisibles pour afficher l'historique des notes officielles.
drop policy if exists "trimestre_select" on public.trimestre;
create policy "trimestre_select" on public.trimestre
    for select to authenticated
    using (
        (classe_id is not null and public.can_read_school_class(classe_id))
        or (classe_id is not null and public.a_ete_inscrit_classe(classe_id))
        or eleve_id = public.current_eleve_id()
    );

-- ---------------------------------------------------------------------------
-- F. Liens parent : re-invitation, revocation ciblee, liste, code HTTP 409
-- ---------------------------------------------------------------------------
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
       set statut = 'expiree'
     where eleve_id = v_eleve_id
       and lower(email_parent) = v_email_parent
       and statut = 'en_attente'
       and expire_le <= now();

    -- Un lien en attente ou actif existe deja : rien a faire. Un lien revoque
    -- peut etre re-propose ; il redeviendra « en_attente » et l'eleve devra
    -- l'accepter a nouveau.
    if exists (
        select 1
        from public.utilisateur u
        join public.parent p
          on p.utilisateur_id = u.id
         and p.eleve_id = v_eleve_id
        where lower(btrim(u.email)) = v_email_parent
          and p.statut in ('en_attente', 'actif')
    ) then
        return;
    end if;

    insert into public.invitation_parent (eleve_id, email_parent, lien, expire_le)
    values (v_eleve_id, v_email_parent, p_lien, now() + interval '30 days')
    on conflict (eleve_id, (lower(email_parent)))
        where (statut = 'en_attente')
    do update set
        lien = excluded.lien,
        expire_le = excluded.expire_le;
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

    if v_email is null or not v_provider_google or v_role not in ('eleve', 'parent') then
        return 0;
    end if;

    select count(*)::integer into v_nombre
      from public.invitation_parent i
     where lower(i.email_parent) = v_email
       and i.statut = 'en_attente'
       and i.expire_le > now()
       and not exists (
           select 1 from public.parent p
           where p.eleve_id = i.eleve_id
             and p.utilisateur_id = auth.uid()
             and p.statut <> 'revoque'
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
           select 1 from public.parent p
           where p.eleve_id = i.eleve_id
             and p.utilisateur_id = auth.uid()
             and p.statut <> 'revoque'
       )
     for update;
    get diagnostics v_nombre = row_count;
    if v_nombre = 0 then
        return 0;
    end if;

    perform 1 from public.utilisateur u where u.id = auth.uid() for update;
    select u.role::text into v_role from public.utilisateur u where u.id = auth.uid();
    if v_role not in ('eleve', 'parent') then
        raise exception 'Ce compte ne peut pas devenir Parent.' using errcode = '42501';
    end if;

    if v_role = 'eleve' then
        select e.id, e.classe_id into v_eleve_id, v_classe_id
          from public.eleve e
         where e.utilisateur_id = auth.uid()
         for update;

        if v_eleve_id is null then
            raise exception using
                errcode = 'PT409',
                message = 'Ce profil Eleve ne peut pas etre converti. Utilisez une adresse e-mail distincte pour le compte Parent.',
                detail = 'parent_conversion_requires_distinct_email';
        end if;
        if v_classe_id is not null then
            perform 1 from public.classe c where c.id = v_classe_id for update;
        end if;

        select exists (select 1 from public.note n where n.eleve_id = v_eleve_id)
            or exists (
                select 1 from public.trimestre t
                where t.eleve_id = v_eleve_id
                   or (v_classe_id is not null and t.classe_id = v_classe_id)
            )
            or exists (
                select 1 from public.liaison_eleve_etablissement lee
                where lee.eleve_id = v_eleve_id
            )
          into v_activite_reelle;

        if v_activite_reelle then
            raise exception using
                errcode = 'PT409',
                message = 'Ce compte Eleve contient deja des donnees scolaires. Utilisez une adresse e-mail distincte pour le compte Parent.',
                detail = 'parent_conversion_requires_distinct_email';
        end if;

        update public.utilisateur
           set role = 'parent'::public.role_utilisateur
         where id = auth.uid()
           and role = 'eleve'::public.role_utilisateur;
    end if;

    -- Nouveau lien, ou lien revoque remis en attente du consentement de l'eleve.
    insert into public.parent (utilisateur_id, eleve_id, lien, statut)
    select auth.uid(), i.eleve_id, i.lien, 'en_attente'
      from public.invitation_parent i
     where lower(i.email_parent) = v_email
       and i.statut = 'en_attente'
       and i.expire_le > now()
    on conflict (utilisateur_id, eleve_id) do update
        set statut = 'en_attente',
            lien = excluded.lien,
            consenti_le = null,
            revoque_le = null
        where public.parent.statut = 'revoque';

    update public.invitation_parent
       set statut = 'consommee'
     where lower(email_parent) = v_email
       and statut = 'en_attente'
       and expire_le > now();

    return v_nombre;
end;
$$;

-- 0020 avait oublie le trigger updated_at de invitation_parent.
drop trigger if exists trg_invitation_parent_updated_at on public.invitation_parent;
create trigger trg_invitation_parent_updated_at
    before update on public.invitation_parent
    for each row execute function public.set_updated_at();

-- Revocation d'un seul parent, par l'eleve ou par ce parent.
create or replace function public.revoquer_lien_parent(
    p_eleve_id uuid,
    p_utilisateur_parent_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if not exists (
        select 1 from public.eleve e
        where e.id = p_eleve_id and e.utilisateur_id = auth.uid()
    ) and p_utilisateur_parent_id is distinct from auth.uid() then
        raise exception 'Lien parent-eleve introuvable.' using errcode = '42501';
    end if;

    update public.parent
       set statut = 'revoque',
           revoque_le = now(),
           consenti_le = null
     where eleve_id = p_eleve_id
       and utilisateur_id = p_utilisateur_parent_id
       and statut in ('en_attente', 'actif');
    return found;
end;
$$;

create or replace function public.lister_parents_eleve()
returns table (
    utilisateur_parent_id uuid,
    nom text,
    prenom text,
    email text,
    lien text,
    statut text,
    consenti_le timestamptz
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
    v_eleve_id := public.current_eleve_id();
    if v_eleve_id is null then
        raise exception 'Profil eleve introuvable.' using errcode = '42501';
    end if;

    return query
    select u.id, u.nom, u.prenom, u.email, p.lien, p.statut, p.consenti_le
      from public.parent p
      join public.utilisateur u on u.id = p.utilisateur_id
     where p.eleve_id = v_eleve_id
       and p.statut in ('en_attente', 'actif')
     order by p.statut, u.nom, u.prenom;
end;
$$;

revoke all on function public.revoquer_lien_parent(uuid, uuid) from public, anon;
revoke all on function public.lister_parents_eleve() from public, anon;
grant execute on function public.revoquer_lien_parent(uuid, uuid) to authenticated;
grant execute on function public.lister_parents_eleve() to authenticated;

-- ---------------------------------------------------------------------------
-- G. L'eleve met fin a sa liaison scolaire
-- ---------------------------------------------------------------------------
-- L'etablissement perd l'acces immediatement ; l'eleve garde ses notes
-- (can_read_school_note : branche « current_eleve_id() = p_eleve_id »).
create or replace function public.quitter_liaison_scolaire(p_liaison_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    perform 1
      from public.liaison_eleve_etablissement l
     where l.id = p_liaison_id
       and l.statut = 'actif'
       and l.eleve_id = public.current_eleve_id()
     for update;
    if not found then
        raise exception 'Liaison active introuvable.' using errcode = 'P0002';
    end if;

    update public.liaison_eleve_etablissement
       set statut = 'inactif',
           date_fin = current_date
     where id = p_liaison_id;

    update public.inscription_eleve_classe
       set statut = 'inactif',
           date_fin = current_date
     where liaison_id = p_liaison_id
       and statut = 'actif';
end;
$$;

revoke all on function public.quitter_liaison_scolaire(uuid) from public, anon;
grant execute on function public.quitter_liaison_scolaire(uuid) to authenticated;

-- Liste des liaisons actives visibles (eleve concerne ou personnel de
-- l'etablissement), avec les noms que le personnel ne peut pas lire dans
-- utilisateur via RLS, et les actions permises.
create or replace function public.lister_liaisons_scolaires()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    eleve_id uuid,
    eleve_nom text,
    eleve_prenom text,
    classe_id uuid,
    classe_nom text,
    statut text,
    date_debut date,
    can_revoke boolean,
    can_quit boolean
)
language sql
stable
security definer
set search_path = ''
as $$
    select l.id,
           l.etablissement_id,
           et.nom,
           l.eleve_id,
           u.nom,
           u.prenom,
           ins.classe_id,
           c.nom,
           l.statut,
           l.date_debut,
           public.is_establishment_admin(l.etablissement_id),
           l.eleve_id = public.current_eleve_id()
      from public.liaison_eleve_etablissement l
      join public.etablissement et on et.id = l.etablissement_id
      join public.eleve e on e.id = l.eleve_id
      join public.utilisateur u on u.id = e.utilisateur_id
      left join lateral (
          select i.classe_id
            from public.inscription_eleve_classe i
           where i.liaison_id = l.id
             and i.statut = 'actif'
           order by i.date_debut, i.id
           limit 1
      ) ins on true
      left join public.classe c on c.id = ins.classe_id
     where auth.uid() is not null
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date)
       and (
           l.eleve_id = public.current_eleve_id()
           or public.is_establishment_admin(l.etablissement_id)
           or exists (
               select 1 from public.inscription_eleve_classe i2
               where i2.liaison_id = l.id
                 and i2.statut = 'actif'
                 and public.can_manage_class(i2.classe_id)
           )
       )
     order by et.nom, u.nom, u.prenom;
$$;

revoke all on function public.lister_liaisons_scolaires() from public, anon;
grant execute on function public.lister_liaisons_scolaires() to authenticated;

-- ---------------------------------------------------------------------------
-- H. Coefficients jusqu'a 999.99
-- ---------------------------------------------------------------------------
alter table public.note alter column coefficient type numeric(5, 2);
alter table public.maquette_pedagogique alter column coefficient type numeric(5, 2);

commit;
