-- Active le consentement scolaire et cloisonne les donnees par classe/source.
begin;

create or replace function public.is_establishment_admin(p_etablissement_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_admin_systeme()
        or (
            public.current_user_role() = 'admin_etablissement'
            and exists (
                select 1
                from public.etablissement e
                where e.id = p_etablissement_id
                  and e.admin_utilisateur_id = auth.uid()
            )
        );
$$;

create or replace function public.can_manage_class(p_classe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_admin_systeme()
        or exists (
            select 1
            from public.classe c
            join public.etablissement e on e.id = c.etablissement_id
            where c.id = p_classe_id
              and (
                  (
                      public.current_user_role() = 'admin_etablissement'
                      and e.admin_utilisateur_id = auth.uid()
                  )
                  or exists (
                      select 1
                      from public.professeur_classe pc
                      join public.professeur p
                        on p.id = pc.professeur_id
                       and p.etablissement_id = pc.etablissement_id
                      where pc.classe_id = c.id
                        and pc.etablissement_id = c.etablissement_id
                        and p.utilisateur_id = auth.uid()
                  )
              )
        );
$$;

create or replace function public.has_active_school_link(p_eleve_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select p_eleve_id = public.current_eleve_id()
        and exists (
        select 1
        from public.liaison_eleve_etablissement l
        where l.eleve_id = p_eleve_id
          and l.statut = 'actif'
          and (l.date_fin is null or l.date_fin >= current_date)
    );
$$;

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
              and l.eleve_id = public.current_eleve_id()
        );
$$;

create or replace function public.current_verified_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select lower(u.email)
    from auth.users u
    where u.id = auth.uid()
      and u.email_confirmed_at is not null;
$$;

create or replace function public.can_write_school_note(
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
        or (
            p_inscription_id is null
            and public.current_eleve_id() = p_eleve_id
            and not public.has_active_school_link(p_eleve_id)
        )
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

revoke all on function public.is_establishment_admin(uuid) from public, anon;
revoke all on function public.can_manage_class(uuid) from public, anon;
revoke all on function public.has_active_school_link(uuid) from public, anon;
revoke all on function public.can_read_school_class(uuid) from public, anon;
revoke all on function public.current_verified_email() from public, anon;
revoke all on function public.can_write_school_note(uuid, uuid) from public, anon;
revoke all on function public.can_read_school_note(uuid, uuid) from public, anon;
grant execute on function public.is_establishment_admin(uuid) to authenticated;
grant execute on function public.can_manage_class(uuid) to authenticated;
grant execute on function public.has_active_school_link(uuid) to authenticated;
grant execute on function public.can_read_school_class(uuid) to authenticated;
grant execute on function public.current_verified_email() to authenticated;
grant execute on function public.can_write_school_note(uuid, uuid) to authenticated;
grant execute on function public.can_read_school_note(uuid, uuid) to authenticated;

create or replace function public.accept_school_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_invitation public.invitation_eleve_etablissement%rowtype;
    v_email text;
    v_eleve_id uuid;
    v_liaison_id uuid;
    v_inscription_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.'
            using errcode = '42501';
    end if;
    if public.current_user_role() <> 'eleve' then
        raise exception 'Seul un compte eleve peut accepter une invitation scolaire.'
            using errcode = '42501';
    end if;

    select lower(u.email)
      into v_email
      from auth.users u
     where u.id = auth.uid()
       and u.email_confirmed_at is not null;

    if v_email is null then
        raise exception 'Une adresse e-mail verifiee est requise.'
            using errcode = '42501';
    end if;

    select i.*
      into v_invitation
      from public.invitation_eleve_etablissement i
     where i.id = p_invitation_id
     for update;

    if not found then
        raise exception 'Invitation introuvable.'
            using errcode = 'P0002';
    end if;
    if v_invitation.statut <> 'en_attente'
       or v_invitation.expire_le <= now() then
        raise exception 'Cette invitation n''est plus disponible.'
            using errcode = '55000';
    end if;
    if v_email <> v_invitation.email_invite then
        raise exception 'L''adresse verifiee ne correspond pas a l''invitation.'
            using errcode = '42501';
    end if;

    v_eleve_id := public.current_eleve_id();
    if v_eleve_id is null then
        raise exception 'Le compte ne possede pas de profil eleve.'
            using errcode = 'P0002';
    end if;

    insert into public.liaison_eleve_etablissement (
        eleve_id, etablissement_id, statut, date_debut, date_fin
    )
    values (
        v_eleve_id, v_invitation.etablissement_id, 'actif', current_date, null
    )
    on conflict (eleve_id, etablissement_id) do update
        set statut = 'actif',
            date_fin = null,
            updated_at = now()
    returning id into v_liaison_id;

    insert into public.inscription_eleve_classe (
        liaison_id, classe_id, etablissement_id, statut
    )
    values (
        v_liaison_id, v_invitation.classe_id,
        v_invitation.etablissement_id, 'actif'
    )
    on conflict (liaison_id, classe_id) where statut = 'actif'
    do nothing
    returning id into v_inscription_id;

    if v_inscription_id is null then
        select i.id
          into v_inscription_id
          from public.inscription_eleve_classe i
         where i.liaison_id = v_liaison_id
           and i.classe_id = v_invitation.classe_id
           and i.statut = 'actif';
    end if;

    update public.invitation_eleve_etablissement
       set statut = 'acceptee',
           acceptee_par_utilisateur_id = auth.uid(),
           acceptee_le = now()
     where id = v_invitation.id;

    return v_inscription_id;
end;
$$;

create or replace function public.cancel_school_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe_id uuid;
begin
    select i.classe_id
      into v_classe_id
      from public.invitation_eleve_etablissement i
     where i.id = p_invitation_id
       and i.statut = 'en_attente'
       and i.expire_le > now()
     for update;

    if not found then
        raise exception 'Invitation en attente introuvable.'
            using errcode = 'P0002';
    end if;
    if not public.can_manage_class(v_classe_id) then
        raise exception 'Gestion de cette classe non autorisee.'
            using errcode = '42501';
    end if;

    update public.invitation_eleve_etablissement
       set statut = 'annulee',
           annulee_le = now()
     where id = p_invitation_id;
end;
$$;

create or replace function public.revoke_school_link(p_liaison_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_etablissement_id uuid;
begin
    select l.etablissement_id
      into v_etablissement_id
      from public.liaison_eleve_etablissement l
     where l.id = p_liaison_id
       and l.statut = 'actif'
     for update;

    if not found then
        raise exception 'Liaison active introuvable.'
            using errcode = 'P0002';
    end if;
    if not public.is_establishment_admin(v_etablissement_id) then
        raise exception 'Seul l''administration de l''etablissement peut revoquer la liaison.'
            using errcode = '42501';
    end if;

    update public.liaison_eleve_etablissement
       set statut = 'inactif',
           date_fin = current_date,
           updated_at = now()
     where id = p_liaison_id;

    update public.inscription_eleve_classe
       set statut = 'inactif',
           date_fin = current_date,
           updated_at = now()
     where liaison_id = p_liaison_id
       and statut = 'actif';
end;
$$;

revoke all on function public.accept_school_invitation(uuid) from public, anon;
revoke all on function public.cancel_school_invitation(uuid) from public, anon;
revoke all on function public.revoke_school_link(uuid) from public, anon;
grant execute on function public.accept_school_invitation(uuid) to authenticated;
grant execute on function public.cancel_school_invitation(uuid) to authenticated;
grant execute on function public.revoke_school_link(uuid) to authenticated;

create or replace function public.valider_note_source_scolaire()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve_id uuid;
    v_classe_id uuid;
begin
    if new.inscription_id is null then
        return new;
    end if;

    select l.eleve_id, i.classe_id
      into v_eleve_id, v_classe_id
      from public.inscription_eleve_classe i
      join public.liaison_eleve_etablissement l
        on l.id = i.liaison_id
       and l.etablissement_id = i.etablissement_id
     where i.id = new.inscription_id
       and i.statut = 'actif'
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date);

    if not found or v_eleve_id <> new.eleve_id then
        raise exception 'La note doit appartenir a une inscription scolaire active.'
            using errcode = '23514';
    end if;

    if not exists (
        select 1
        from public.maquette_pedagogique m
        where m.classe_id = v_classe_id
          and m.matiere_id = new.matiere_id
    ) then
        raise exception 'La matiere ne fait pas partie du referentiel de la classe.'
            using errcode = '23514';
    end if;

    if new.trimestre_id is not null
       and not exists (
            select 1
            from public.trimestre t
            where t.id = new.trimestre_id
              and t.classe_id = v_classe_id
       ) then
        raise exception 'La periode ne correspond pas a la classe de l''inscription.'
            using errcode = '23514';
    end if;

    return new;
end;
$$;

drop trigger if exists trg_valider_note_source_scolaire on public.note;
create trigger trg_valider_note_source_scolaire
    before insert or update on public.note
    for each row execute function public.valider_note_source_scolaire();
revoke all on function public.valider_note_source_scolaire()
    from public, anon, authenticated;

create or replace function public.valider_maquette_classe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.classe_id is not null
       and not exists (
            select 1
            from public.classe c
            where c.id = new.classe_id
              and c.etablissement_id = new.etablissement_id
       ) then
        raise exception 'La classe et l''etablissement de la maquette ne correspondent pas.'
            using errcode = '23514';
    end if;
    return new;
end;
$$;

drop trigger if exists trg_valider_maquette_classe on public.maquette_pedagogique;
create trigger trg_valider_maquette_classe
    before insert or update on public.maquette_pedagogique
    for each row execute function public.valider_maquette_classe();
revoke all on function public.valider_maquette_classe()
    from public, anon, authenticated;

drop policy if exists "professeur_classe_select" on public.professeur_classe;
drop policy if exists "professeur_classe_insert" on public.professeur_classe;
drop policy if exists "professeur_classe_update" on public.professeur_classe;
drop policy if exists "professeur_classe_delete" on public.professeur_classe;
create policy "professeur_classe_select" on public.professeur_classe
    for select to authenticated
    using (
        public.can_manage_class(classe_id)
        or exists (
            select 1 from public.professeur p
            where p.id = professeur_classe.professeur_id
              and p.utilisateur_id = auth.uid()
        )
    );
create policy "professeur_classe_insert" on public.professeur_classe
    for insert to authenticated
    with check (public.is_establishment_admin(etablissement_id));
create policy "professeur_classe_update" on public.professeur_classe
    for update to authenticated
    using (public.is_establishment_admin(etablissement_id))
    with check (public.is_establishment_admin(etablissement_id));
create policy "professeur_classe_delete" on public.professeur_classe
    for delete to authenticated
    using (public.is_establishment_admin(etablissement_id));

drop policy if exists "invitation_eleve_select" on public.invitation_eleve_etablissement;
drop policy if exists "invitation_eleve_insert" on public.invitation_eleve_etablissement;
create policy "invitation_eleve_select" on public.invitation_eleve_etablissement
    for select to authenticated
    using (
        (
            public.current_user_role() = 'eleve'
            and public.current_verified_email() = email_invite
        )
        or public.can_manage_class(classe_id)
    );
create policy "invitation_eleve_insert" on public.invitation_eleve_etablissement
    for insert to authenticated
    with check (
        cree_par_utilisateur_id = auth.uid()
        and public.can_manage_class(classe_id)
    );

drop policy if exists "inscription_eleve_select" on public.inscription_eleve_classe;
create policy "inscription_eleve_select" on public.inscription_eleve_classe
    for select to authenticated
    using (
        exists (
            select 1
            from public.liaison_eleve_etablissement l
            where l.id = inscription_eleve_classe.liaison_id
              and l.eleve_id = public.current_eleve_id()
        )
        or (
            statut = 'actif'
            and public.can_manage_class(classe_id)
            and exists (
                select 1
                from public.liaison_eleve_etablissement l
                where l.id = inscription_eleve_classe.liaison_id
                  and l.statut = 'actif'
                  and (l.date_fin is null or l.date_fin >= current_date)
            )
        )
    );

drop policy if exists "type_evaluation_classe_select" on public.type_evaluation_classe;
drop policy if exists "type_evaluation_classe_insert" on public.type_evaluation_classe;
drop policy if exists "type_evaluation_classe_update" on public.type_evaluation_classe;
drop policy if exists "type_evaluation_classe_delete" on public.type_evaluation_classe;
create policy "type_evaluation_classe_select" on public.type_evaluation_classe
    for select to authenticated
    using (public.can_read_school_class(classe_id));
create policy "type_evaluation_classe_insert" on public.type_evaluation_classe
    for insert to authenticated
    with check (public.can_manage_class(classe_id));
create policy "type_evaluation_classe_update" on public.type_evaluation_classe
    for update to authenticated
    using (public.can_manage_class(classe_id))
    with check (public.can_manage_class(classe_id));
create policy "type_evaluation_classe_delete" on public.type_evaluation_classe
    for delete to authenticated
    using (public.can_manage_class(classe_id));

revoke all on table
    public.professeur_classe,
    public.invitation_eleve_etablissement,
    public.inscription_eleve_classe,
    public.type_evaluation_classe
from public, anon, authenticated;
grant select, insert, update, delete on public.professeur_classe to authenticated;
grant select, insert on public.invitation_eleve_etablissement to authenticated;
grant select on public.inscription_eleve_classe to authenticated;
grant select, insert, update, delete on public.type_evaluation_classe to authenticated;

drop policy if exists "liaison_select" on public.liaison_eleve_etablissement;
drop policy if exists "liaison_insert" on public.liaison_eleve_etablissement;
drop policy if exists "liaison_update" on public.liaison_eleve_etablissement;
drop policy if exists "liaison_delete" on public.liaison_eleve_etablissement;
create policy "liaison_select" on public.liaison_eleve_etablissement
    for select to authenticated
    using (
        eleve_id = public.current_eleve_id()
        or public.is_admin_systeme()
        or exists (
            select 1
            from public.inscription_eleve_classe i
            where i.liaison_id = liaison_eleve_etablissement.id
              and i.statut = 'actif'
              and public.can_manage_class(i.classe_id)
        )
    );
revoke insert, update, delete on public.liaison_eleve_etablissement
    from public, anon, authenticated;
grant select on public.liaison_eleve_etablissement to authenticated;

drop policy if exists "note_select" on public.note;
drop policy if exists "note_insert" on public.note;
drop policy if exists "note_update" on public.note;
drop policy if exists "note_delete" on public.note;
create policy "note_select" on public.note
    for select to authenticated
    using (public.can_read_school_note(eleve_id, inscription_id));
create policy "note_insert" on public.note
    for insert to authenticated
    with check (public.can_write_school_note(eleve_id, inscription_id));
create policy "note_update" on public.note
    for update to authenticated
    using (public.can_write_school_note(eleve_id, inscription_id))
    with check (public.can_write_school_note(eleve_id, inscription_id));
create policy "note_delete" on public.note
    for delete to authenticated
    using (public.can_write_school_note(eleve_id, inscription_id));
revoke all on table public.note from public, anon, authenticated;
grant select, insert, update, delete on public.note to authenticated;

drop policy if exists "matiere_personal_insert" on public.matiere;
drop policy if exists "matiere_personal_update" on public.matiere;
drop policy if exists "matiere_personal_delete" on public.matiere;
create policy "matiere_personal_insert" on public.matiere
    for insert to authenticated
    with check (
        eleve_id = public.current_eleve_id()
        and not public.has_active_school_link(eleve_id)
    );
create policy "matiere_personal_update" on public.matiere
    for update to authenticated
    using (
        eleve_id = public.current_eleve_id()
        and not public.has_active_school_link(eleve_id)
    )
    with check (
        eleve_id = public.current_eleve_id()
        and not public.has_active_school_link(eleve_id)
    );
create policy "matiere_personal_delete" on public.matiere
    for delete to authenticated
    using (
        eleve_id = public.current_eleve_id()
        and not public.has_active_school_link(eleve_id)
    );

drop policy if exists "trimestre_select" on public.trimestre;
drop policy if exists "trimestre_insert" on public.trimestre;
drop policy if exists "trimestre_update" on public.trimestre;
drop policy if exists "trimestre_delete" on public.trimestre;
create policy "trimestre_select" on public.trimestre
    for select to authenticated
    using (
        (classe_id is not null and public.can_read_school_class(classe_id))
        or eleve_id = public.current_eleve_id()
    );
create policy "trimestre_insert" on public.trimestre
    for insert to authenticated
    with check (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            eleve_id = public.current_eleve_id()
            and not public.has_active_school_link(eleve_id)
        )
    );
create policy "trimestre_update" on public.trimestre
    for update to authenticated
    using (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            eleve_id = public.current_eleve_id()
            and not public.has_active_school_link(eleve_id)
        )
    )
    with check (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            eleve_id = public.current_eleve_id()
            and not public.has_active_school_link(eleve_id)
        )
    );
create policy "trimestre_delete" on public.trimestre
    for delete to authenticated
    using (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            eleve_id = public.current_eleve_id()
            and not public.has_active_school_link(eleve_id)
        )
    );

drop policy if exists "maquette_select" on public.maquette_pedagogique;
drop policy if exists "maquette_insert" on public.maquette_pedagogique;
drop policy if exists "maquette_update" on public.maquette_pedagogique;
drop policy if exists "maquette_delete" on public.maquette_pedagogique;
create policy "maquette_select" on public.maquette_pedagogique
    for select to authenticated
    using (
        (classe_id is not null and public.can_read_school_class(classe_id))
        or (
            classe_id is null
            and public.can_read_establishment(etablissement_id)
        )
    );
create policy "maquette_insert" on public.maquette_pedagogique
    for insert to authenticated
    with check (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            classe_id is null
            and public.is_establishment_admin(etablissement_id)
        )
    );
create policy "maquette_update" on public.maquette_pedagogique
    for update to authenticated
    using (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            classe_id is null
            and public.is_establishment_admin(etablissement_id)
        )
    )
    with check (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            classe_id is null
            and public.is_establishment_admin(etablissement_id)
        )
    );
create policy "maquette_delete" on public.maquette_pedagogique
    for delete to authenticated
    using (
        (
            classe_id is not null
            and public.can_manage_class(classe_id)
        )
        or (
            classe_id is null
            and public.is_establishment_admin(etablissement_id)
        )
    );

drop policy if exists "edt_select" on public.emploi_du_temps;
drop policy if exists "edt_insert" on public.emploi_du_temps;
drop policy if exists "edt_update" on public.emploi_du_temps;
drop policy if exists "edt_delete" on public.emploi_du_temps;
create policy "edt_select" on public.emploi_du_temps
    for select to authenticated
    using (
        (
            eleve_id is not null
            and (
                eleve_id = public.current_eleve_id()
                or public.is_admin_systeme()
            )
        )
        or (
            classe_id is not null
            and public.can_read_school_class(classe_id)
        )
    );
create policy "edt_insert" on public.emploi_du_temps
    for insert to authenticated
    with check (
        (
            eleve_id = public.current_eleve_id()
            and classe_id is null
        )
        or (
            classe_id is not null
            and eleve_id is null
            and public.can_manage_class(classe_id)
        )
    );
create policy "edt_update" on public.emploi_du_temps
    for update to authenticated
    using (
        (
            eleve_id = public.current_eleve_id()
            and classe_id is null
        )
        or (
            classe_id is not null
            and eleve_id is null
            and public.can_manage_class(classe_id)
        )
    )
    with check (
        (
            eleve_id = public.current_eleve_id()
            and classe_id is null
        )
        or (
            classe_id is not null
            and eleve_id is null
            and public.can_manage_class(classe_id)
        )
    );
create policy "edt_delete" on public.emploi_du_temps
    for delete to authenticated
    using (
        (
            eleve_id = public.current_eleve_id()
            and classe_id is null
        )
        or (
            classe_id is not null
            and eleve_id is null
            and public.can_manage_class(classe_id)
        )
    );

drop policy if exists "plan_etude_select" on public.plan_etude;
create policy "plan_etude_select" on public.plan_etude
    for select to authenticated
    using (
        eleve_id = public.current_eleve_id()
        or public.is_admin_systeme()
    );

commit;
