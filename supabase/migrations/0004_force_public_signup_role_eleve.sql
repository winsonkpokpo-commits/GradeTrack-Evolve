-- Public Auth signups must never choose their application role through
-- user-editable raw_user_meta_data. Trusted provisioning flows can assign
-- elevated roles separately after account creation.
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

    return new;
end;
$$;
