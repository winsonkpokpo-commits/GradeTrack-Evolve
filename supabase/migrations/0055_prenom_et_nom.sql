-- =============================================================================
-- 0055 — « NOM Prénom » : ne plus prendre le nom de famille pour le prénom
--
-- Google n'envoie qu'un nom complet, et le premier mot devenait le prénom. Quand ce premier
-- mot est tout en capitales et pas le dernier, c'est le nom de famille : on remet dans l'ordre,
-- à l'inscription et pour les comptes existants. Sans capitales, rien ne permet de trancher :
-- chacun corrige dans « Mon compte ». Rejouable (une fois remis dans l'ordre, rien ne change).
-- =============================================================================
begin;

create or replace function public.nom_et_prenom_inverses(p_nom text, p_prenom text)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select coalesce(
        char_length(btrim(p_prenom)) > 1
        and p_prenom = upper(p_prenom) and p_prenom <> lower(p_prenom)
        and p_nom <> upper(p_nom)
        and p_nom <> 'Utilisateur',
        false
    );
$$;
revoke all on function public.nom_et_prenom_inverses(text, text) from public, anon, authenticated;

-- Fonction de 0026, avec seulement la remise en ordre en plus.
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

    -- « DOSSOU Afi » : le mot tout en capitales est le nom de famille. Seulement quand
    -- le nom complet a ete decoupe ici ; un prenom et un nom saisis a part sont respectes.
    if nullif(btrim(v_meta ->> 'prenom'), '') is null
       and nullif(btrim(v_meta ->> 'given_name'), '') is null
       and public.nom_et_prenom_inverses(v_nom, v_prenom) then
        select v_prenom, v_nom into v_nom, v_prenom;
    end if;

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

update public.utilisateur set nom = prenom, prenom = nom
where public.nom_et_prenom_inverses(nom, prenom);

commit;
