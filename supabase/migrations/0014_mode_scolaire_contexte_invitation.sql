-- Expose uniquement le contexte scolaire necessaire aux parcours d'invitation.
begin;

create or replace function public.lister_invitations_scolaires()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    classe_id uuid,
    classe_nom text,
    email_invite text,
    statut text,
    expire_le timestamptz,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select i.id,
           i.etablissement_id,
           e.nom,
           i.classe_id,
           c.nom,
           i.email_invite,
           i.statut,
           i.expire_le,
           i.created_at
      from public.invitation_eleve_etablissement i
      join public.etablissement e on e.id = i.etablissement_id
      join public.classe c
        on c.id = i.classe_id
       and c.etablissement_id = i.etablissement_id
     where auth.uid() is not null
       and i.statut = 'en_attente'
       and i.expire_le > now()
       and (
           (
               public.current_user_role() = 'eleve'
               and public.current_verified_email() = i.email_invite
           )
           or public.can_manage_class(i.classe_id)
       )
     order by i.created_at desc;
$$;

create or replace function public.lister_classes_scolaires_gerees()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    nom text,
    niveau text,
    annee_scolaire text
)
language sql
stable
security definer
set search_path = ''
as $$
    select c.id,
           c.etablissement_id,
           e.nom,
           c.nom,
           c.niveau,
           c.annee_scolaire
      from public.classe c
      join public.etablissement e on e.id = c.etablissement_id
     where auth.uid() is not null
       and public.can_manage_class(c.id)
     order by e.nom, c.nom;
$$;

revoke all on function public.lister_invitations_scolaires() from public, anon;
revoke all on function public.lister_classes_scolaires_gerees() from public, anon;
grant execute on function public.lister_invitations_scolaires() to authenticated;
grant execute on function public.lister_classes_scolaires_gerees() to authenticated;

commit;
