-- 0026 : reinscription apres suppression d'un compte Auth.
--
-- public.utilisateur n'a pas de cle etrangere vers auth.users : supprimer un
-- compte depuis le tableau de bord Supabase laisse son profil (« orphelin »).
-- A la reinscription avec la meme adresse, handle_new_user (0022) rencontrait
-- utilisateur_email_key et ne creait aucun profil : la connexion reussissait
-- puis l'application affichait « profil introuvable ».
--
--  A. retirer_profil_orphelin(email) supprime le profil orphelin de cette
--     adresse, seulement si aucune donnee non rattachee en cascade ne le
--     reference (notes, professeur, parent, etablissement, notification...) :
--     dans ce cas la suppression echoue sur une cle etrangere et le profil
--     est conserve. Les donnees personnelles de l'eleve supprime (matieres,
--     periodes, disponibilites...) partent en cascade avec lui.
--  B. provisionner_profil_utilisateur(id) porte la logique de handle_new_user
--     et retire d'abord un profil orphelin de la meme adresse.
--  C. Rattrapage des comptes Auth actuellement sans profil.
--
-- La suppression complete d'un compte (et le sort des notes officielles)
-- reste une decision separee : cette migration ne supprime aucun compte actif.
-- Rejouable : create or replace, on conflict do nothing.
begin;

-- ---------------------------------------------------------------------------
-- A. Retrait d'un profil orphelin
-- ---------------------------------------------------------------------------
create or replace function public.retirer_profil_orphelin(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id uuid;
begin
    select u.id
      into v_id
      from public.utilisateur u
     where u.email = p_email
       and not exists (select 1 from auth.users au where au.id = u.id);

    if v_id is null then
        return false;
    end if;

    begin
        delete from public.utilisateur where id = v_id;
    exception
        when foreign_key_violation then
            raise warning
                'Orphan profile % kept: other records still reference it', v_id;
            return false;
    end;
    return true;
end;
$$;

revoke all on function public.retirer_profil_orphelin(text)
    from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- B. Provisionnement du profil applicatif
-- ---------------------------------------------------------------------------
create or replace function public.provisionner_profil_utilisateur(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_email text;
    v_meta jsonb;
    v_full_name text;
    v_name_parts text[];
    v_nom text;
    v_prenom text;
begin
    select au.email, coalesce(au.raw_user_meta_data, '{}'::jsonb)
      into v_email, v_meta
      from auth.users au
     where au.id = p_user_id;

    if nullif(btrim(v_email), '') is null then
        raise warning
            'Skipping application profile provisioning for auth user %: email is missing',
            p_user_id;
        return false;
    end if;

    v_full_name := nullif(
        regexp_replace(
            coalesce(
                nullif(btrim(v_meta ->> 'full_name'), ''),
                nullif(btrim(v_meta ->> 'name'), ''),
                ''
            ),
            '\s+',
            ' ',
            'g'
        ),
        ''
    );
    v_name_parts := regexp_split_to_array(coalesce(v_full_name, ''), '\s+');

    v_nom := coalesce(
        nullif(btrim(v_meta ->> 'nom'), ''),
        nullif(btrim(v_meta ->> 'family_name'), ''),
        case
            when array_length(v_name_parts, 1) > 1
                then v_name_parts[array_length(v_name_parts, 1)]
        end,
        'Utilisateur'
    );
    v_prenom := coalesce(
        nullif(btrim(v_meta ->> 'prenom'), ''),
        nullif(btrim(v_meta ->> 'given_name'), ''),
        nullif(v_name_parts[1], ''),
        'Utilisateur'
    );

    -- Un compte Auth supprime puis recree laisse un profil sans compte qui
    -- bloque l'adresse : on le retire s'il ne porte aucune donnee protegee.
    if exists (
        select 1 from public.utilisateur u
        where u.email = v_email and u.id <> p_user_id
    ) and not public.retirer_profil_orphelin(v_email) then
        raise warning
            'Skipping application profile provisioning for auth user %: email already belongs to another profile',
            p_user_id;
        return false;
    end if;

    insert into public.utilisateur (id, email, nom, prenom, role)
    values (
        p_user_id,
        v_email,
        v_nom,
        v_prenom,
        'eleve'::public.role_utilisateur
    )
    on conflict (id) do update
    set email = excluded.email,
        nom = excluded.nom,
        prenom = excluded.prenom;

    insert into public.eleve (utilisateur_id)
    select id
    from public.utilisateur
    where id = p_user_id
      and role = 'eleve'::public.role_utilisateur
    on conflict (utilisateur_id) do nothing;

    return true;
end;
$$;

revoke all on function public.provisionner_profil_utilisateur(uuid)
    from public, anon, authenticated;

-- Le trigger on_auth_user_created (0022) appelle toujours handle_new_user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.provisionner_profil_utilisateur(new.id);
    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- C. Rattrapage des comptes Auth sans profil
-- ---------------------------------------------------------------------------
do $$
declare
    v_user record;
begin
    for v_user in
        select au.id
        from auth.users au
        where not exists (select 1 from public.utilisateur u where u.id = au.id)
        order by au.created_at
    loop
        perform public.provisionner_profil_utilisateur(v_user.id);
    end loop;
end;
$$;

-- Intention d'onboarding admin (0024) pour les comptes rattrapes.
insert into public.admin_etablissement_onboarding (utilisateur_id)
select au.id
from auth.users au
join public.utilisateur u on u.id = au.id
where au.raw_user_meta_data ->> 'type_compte' = 'admin_etablissement'
  and u.role = 'eleve'::public.role_utilisateur
on conflict (utilisateur_id) do nothing;

commit;
