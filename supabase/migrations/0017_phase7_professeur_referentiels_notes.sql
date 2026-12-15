-- Phase 7 (suite) : espace professeur, referentiels de classe, notes officielles,
-- emploi du temps scolaire et publication Supabase Realtime.
begin;

-- 1. Restreindre la creation/modification/suppression de classes aux administrateurs
--    d'etablissement (incluant les co-admins approuves dans admin_etablissement_membre).
drop policy if exists "classe_insert" on public.classe;
drop policy if exists "classe_update" on public.classe;
drop policy if exists "classe_delete" on public.classe;
create policy "classe_insert" on public.classe
    for insert to authenticated
    with check (public.is_establishment_admin(etablissement_id));
create policy "classe_update" on public.classe
    for update to authenticated
    using (public.is_establishment_admin(etablissement_id))
    with check (public.is_establishment_admin(etablissement_id));
create policy "classe_delete" on public.classe
    for delete to authenticated
    using (public.is_establishment_admin(etablissement_id));

-- 2. Durcir current_user_is_staff_of_student : uniquement si l'eleve a une
--    liaison active ET une inscription active dans une classe geree par le membre.
create or replace function public.current_user_is_staff_of_student(p_eleve_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_admin_systeme()
        or exists (
            select 1
            from public.inscription_eleve_classe i
            join public.liaison_eleve_etablissement l
              on l.id = i.liaison_id
             and l.etablissement_id = i.etablissement_id
            where l.eleve_id = p_eleve_id
              and l.statut = 'actif'
              and (l.date_fin is null or l.date_fin >= current_date)
              and i.statut = 'actif'
              and public.can_manage_class(i.classe_id)
        );
$$;

-- 3. Lister les etablissements administres par l'utilisateur courant.
create or replace function public.lister_etablissements_admin()
returns table (
    id uuid,
    nom text,
    ville text,
    type_etablissement text
)
language sql
stable
security definer
set search_path = ''
as $$
    select e.id, e.nom, e.ville, e.type_etablissement
    from public.etablissement e
    where auth.uid() is not null
      and public.is_establishment_admin(e.id)
    order by e.nom, e.ville;
$$;

-- 4. Lister les eleves activement inscrits dans une classe geree (avec nom/prenom/email).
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
    select i.id as inscription_id,
           i.liaison_id,
           l.eleve_id,
           coalesce(nullif(btrim(u.nom), ''), e.nom) as nom,
           coalesce(nullif(btrim(u.prenom), ''), e.prenom) as prenom,
           u.email,
           i.date_debut
      from public.inscription_eleve_classe i
      join public.liaison_eleve_etablissement l
        on l.id = i.liaison_id
       and l.etablissement_id = i.etablissement_id
      join public.eleve e
        on e.id = l.eleve_id
      join public.utilisateur u
        on u.id = e.utilisateur_id
     where i.classe_id = p_classe_id
       and i.statut = 'actif'
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date)
     order by coalesce(nullif(btrim(u.nom), ''), e.nom, ''),
              coalesce(nullif(btrim(u.prenom), ''), e.prenom, ''),
              u.email;
end;
$$;

-- 5. Affecter un professeur existant (par e-mail) a une classe d'un etablissement administre.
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
    v_professeur_id uuid;
    v_email text;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;

    select c.etablissement_id
      into v_etablissement_id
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

    select u.*
      into v_user
      from public.utilisateur u
     where lower(u.email) = v_email;
    if not found then
        raise exception 'Aucun compte utilisateur trouve pour cette adresse e-mail.'
            using errcode = 'P0002';
    end if;

    if v_user.role = 'eleve'::public.role_utilisateur then
        update public.utilisateur
           set role = 'professeur'::public.role_utilisateur
         where id = v_user.id;
    elsif v_user.role not in ('professeur'::public.role_utilisateur, 'admin_etablissement'::public.role_utilisateur) then
        raise exception 'Ce role utilisateur ne peut pas etre affecte comme professeur.'
            using errcode = '42501';
    end if;

    insert into public.professeur (utilisateur_id, etablissement_id, nom, prenom, specialite)
    values (
        v_user.id,
        v_etablissement_id,
        nullif(btrim(v_user.nom), ''),
        nullif(btrim(v_user.prenom), ''),
        nullif(btrim(coalesce(p_specialite, '')), '')
    )
    on conflict (utilisateur_id, etablissement_id) do update
        set specialite = coalesce(excluded.specialite, public.professeur.specialite),
            updated_at = now()
    returning id into v_professeur_id;

    insert into public.professeur_classe (professeur_id, classe_id, etablissement_id)
    values (v_professeur_id, p_classe_id, v_etablissement_id)
    on conflict (professeur_id, classe_id) do nothing;

    return v_professeur_id;
end;
$$;

-- 6. Emploi du temps officiel consolidé pour l'élève connecté (toutes ses classes actives).
create or replace function public.lister_emploi_du_temps_scolaire_eleve()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    classe_id uuid,
    classe_nom text,
    matiere_id uuid,
    matiere_nom text,
    jour_semaine smallint,
    heure_debut time,
    heure_fin time,
    salle text
)
language sql
stable
security definer
set search_path = ''
as $$
    select edt.id,
           c.etablissement_id,
           e.nom as etablissement_nom,
           edt.classe_id,
           c.nom as classe_nom,
           edt.matiere_id,
           m.nom as matiere_nom,
           edt.jour_semaine,
           edt.heure_debut,
           edt.heure_fin,
           edt.salle
      from public.emploi_du_temps edt
      join public.classe c on c.id = edt.classe_id
      join public.etablissement e on e.id = c.etablissement_id
      left join public.matiere m on m.id = edt.matiere_id
      join public.inscription_eleve_classe i
        on i.classe_id = edt.classe_id
       and i.statut = 'actif'
      join public.liaison_eleve_etablissement l
        on l.id = i.liaison_id
       and l.etablissement_id = i.etablissement_id
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date)
     where l.eleve_id = public.current_eleve_id()
       and edt.classe_id is not null
     order by edt.jour_semaine, edt.heure_debut, e.nom, c.nom;
$$;

revoke all on function public.lister_etablissements_admin() from public, anon;
revoke all on function public.lister_eleves_classe_scolaire(uuid) from public, anon;
revoke all on function public.assigner_professeur_classe(uuid, text, text) from public, anon;
revoke all on function public.lister_emploi_du_temps_scolaire_eleve() from public, anon;
grant execute on function public.lister_etablissements_admin() to authenticated;
grant execute on function public.lister_eleves_classe_scolaire(uuid) to authenticated;
grant execute on function public.assigner_professeur_classe(uuid, text, text) to authenticated;
grant execute on function public.lister_emploi_du_temps_scolaire_eleve() to authenticated;

-- 7. Activer Supabase Realtime sur les tables de Phase 7 (exceptions typees uniquement).
do $$
begin
    alter publication supabase_realtime add table public.note;
exception
    when duplicate_object or undefined_object then null;
end $$;

do $$
begin
    alter publication supabase_realtime add table public.emploi_du_temps;
exception
    when duplicate_object or undefined_object then null;
end $$;

do $$
begin
    alter publication supabase_realtime add table public.invitation_eleve_etablissement;
exception
    when duplicate_object or undefined_object then null;
end $$;

commit;
