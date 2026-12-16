create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_full_name text;
    v_name_parts text[];
    v_nom text;
    v_prenom text;
begin
    v_full_name := nullif(
        regexp_replace(
            coalesce(
                nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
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
        nullif(btrim(new.raw_user_meta_data ->> 'nom'), ''),
        nullif(btrim(new.raw_user_meta_data ->> 'family_name'), ''),
        case
            when array_length(v_name_parts, 1) > 1
                then v_name_parts[array_length(v_name_parts, 1)]
        end,
        'Utilisateur'
    );
    v_prenom := coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'prenom'), ''),
        nullif(btrim(new.raw_user_meta_data ->> 'given_name'), ''),
        nullif(v_name_parts[1], ''),
        'Utilisateur'
    );

    -- Keep auth/profile IDs aligned; a conflicting email on another ID must not
    -- transfer the existing profile and is rejected by the unique constraint.
    insert into public.utilisateur (id, email, nom, prenom, role)
    values (
        new.id,
        new.email,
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
    where id = new.id
      and role = 'eleve'::public.role_utilisateur
    on conflict (utilisateur_id) do nothing;

    return new;
end;
$$;

alter table public.eleve
    drop constraint if exists eleve_utilisateur_id_fkey;

alter table public.eleve
    add constraint eleve_utilisateur_id_fkey
    foreign key (utilisateur_id)
    references public.utilisateur (id)
    on delete cascade;
