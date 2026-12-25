-- =============================================================================
-- 0058 — Trimestres ou semestres pour l'élève qui suit ses notes seul
--
-- Jusqu'ici, un élève sans école devait créer ses périodes à la main. Il a maintenant les
-- périodes de l'année toutes prêtes : trimestres par défaut, ou semestres s'il le choisit.
-- Relié à une école, il garde le calendrier de l'école, comme avant.
--
-- * eleve.calendrier : son choix.
-- * trimestre.calendrier, annee, rang : remplis pour une période préparée d'office, vides
--   pour une période de classe ou créée à la main.
-- * Changer de calendrier reclasse les notes de l'année ; note.trimestre_autre_id garde
--   la période d'avant, donc revenir en arrière ne perd rien.
-- * Ces périodes d'office n'empêchent pas de convertir un compte élève vide en compte
--   parent ou professeur : les deux fonctions concernées les ignorent.
-- Rejouable.
-- =============================================================================
begin;

-- 1. Colonnes -----------------------------------------------------------------------
alter table public.eleve add column if not exists calendrier text not null default 'trimestre';
alter table public.trimestre
    add column if not exists calendrier text,
    add column if not exists annee text,
    add column if not exists rang smallint;
alter table public.note add column if not exists trimestre_autre_id uuid
    references public.trimestre (id) on delete set null;

alter table public.eleve drop constraint if exists eleve_calendrier_valide;
alter table public.eleve add constraint eleve_calendrier_valide
    check (calendrier in ('trimestre', 'semestre'));
alter table public.trimestre drop constraint if exists trimestre_periode_office;
alter table public.trimestre add constraint trimestre_periode_office check (
    (calendrier is null and annee is null and rang is null)
    or (
        eleve_id is not null and annee is not null and rang is not null and calendrier is not null
        and annee ~ '^[0-9]{4}-[0-9]{4}$'
        and ((calendrier = 'trimestre' and rang between 1 and 3)
          or (calendrier = 'semestre' and rang between 1 and 2))
    )
);
comment on column public.eleve.calendrier is
    'Découpage de l''année choisi par l''élève sans école : trimestre ou semestre.';
comment on column public.trimestre.rang is
    'Rang d''une période préparée d''office pour l''élève ; NULL pour les autres périodes.';
comment on column public.note.trimestre_autre_id is
    'Période de la note dans l''autre calendrier, pour y revenir sans perte.';

-- Le nom reste unique parmi les périodes créées à la main ; celles d'office reviennent
-- chaque année avec le même nom.
drop index if exists public.trimestre_eleve_nom_unique;
create unique index trimestre_eleve_nom_unique
    on public.trimestre (eleve_id, lower(btrim(nom)))
    where eleve_id is not null and calendrier is null;
create unique index if not exists trimestre_eleve_office_unique
    on public.trimestre (eleve_id, annee, calendrier, rang)
    where calendrier is not null;
create index if not exists note_trimestre_autre_idx on public.note (trimestre_autre_id)
    where trimestre_autre_id is not null;

-- 2. Préparer les périodes, ou changer de calendrier ----------------------------------
-- p_calendrier null : garder le choix actuel et préparer l'année si besoin.
create or replace function public.choisir_calendrier(p_calendrier text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
    v_jour date := (now() at time zone 'Africa/Porto-Novo')::date;
    v_calendrier text;
    v_a integer;
    v_annee text;
begin
    if v_eleve is null then
        raise exception 'Réservé à un élève.' using errcode = 'PT403', detail = 'eleve_requis';
    end if;
    if p_calendrier is not null and p_calendrier not in ('trimestre', 'semestre') then
        raise exception 'Calendrier inconnu.' using errcode = 'PT422', detail = 'calendrier_invalide';
    end if;
    -- Une seule préparation à la fois pour un élève.
    select e.calendrier into v_calendrier from public.eleve e where e.id = v_eleve for update;
    if public.has_active_school_link(v_eleve) then
        raise exception 'L''école choisit le calendrier.' using errcode = 'PT409', detail = 'ecole_active';
    end if;
    if p_calendrier is not null and p_calendrier <> v_calendrier then
        update public.eleve set calendrier = p_calendrier where id = v_eleve;
        v_calendrier := p_calendrier;
    end if;

    -- L'année scolaire commence en août, comme dans l'application.
    v_a := extract(year from v_jour)::integer - case when extract(month from v_jour) < 8 then 1 else 0 end;
    v_annee := v_a || '-' || (v_a + 1);

    insert into public.trimestre (eleve_id, nom, date_debut, date_fin, calendrier, annee, rang)
    select v_eleve, p.nom, p.debut, p.fin, p.calendrier, v_annee, p.rang
      from (values
        ('trimestre', 1, '1er trimestre', make_date(v_a, 9, 15), make_date(v_a, 12, 20)),
        ('trimestre', 2, '2e trimestre', make_date(v_a + 1, 1, 4), make_date(v_a + 1, 3, 31)),
        ('trimestre', 3, '3e trimestre', make_date(v_a + 1, 4, 1), make_date(v_a + 1, 6, 30)),
        ('semestre', 1, '1er semestre', make_date(v_a, 9, 15), make_date(v_a + 1, 1, 31)),
        ('semestre', 2, '2e semestre', make_date(v_a + 1, 2, 1), make_date(v_a + 1, 6, 30))
      ) as p (calendrier, rang, nom, debut, fin)
     where p.calendrier = v_calendrier
    on conflict do nothing;

    -- Reclasser les notes personnelles de l'année : sans période, ou dans l'autre calendrier.
    -- D'abord la période gardée en mémoire ; sinon le rang quand il ne laisse pas de doute
    -- (T1 dans S1, T3 dans S2) ; sinon la date de la note.
    with office as (
        select t.id, t.calendrier, t.rang, t.date_debut
          from public.trimestre t
         where t.eleve_id = v_eleve and t.annee = v_annee
    ),
    a_classer as (
        select n.id, n.trimestre_id as avant, n.trimestre_autre_id as memoire, o.rang as rang_avant,
               greatest(1, (select max(d.rang) from office d
                             where d.calendrier = v_calendrier and d.date_debut <= n.date_evaluation)) as selon_date
          from public.note n
          left join office o on o.id = n.trimestre_id
         where n.eleve_id = v_eleve
           and n.inscription_id is null
           and ((n.trimestre_id is null
                 and n.date_evaluation between make_date(v_a, 8, 1) and make_date(v_a + 1, 7, 31))
             or o.calendrier <> v_calendrier)
    ),
    classees as (
        select a.id, a.avant,
               coalesce(
                   (select m.id from office m where m.id = a.memoire and m.calendrier = v_calendrier),
                   (select c.id from office c
                     where c.calendrier = v_calendrier
                       and c.rang = case
                           when a.rang_avant is null then a.selon_date
                           when v_calendrier = 'semestre' then
                               case a.rang_avant when 1 then 1 when 3 then 2 else a.selon_date end
                           when a.rang_avant = 1 then least(a.selon_date, 2)
                           else greatest(a.selon_date, 2)
                       end)
               ) as apres
          from a_classer a
    )
    update public.note n
       set trimestre_id = c.apres, trimestre_autre_id = c.avant
      from classees c
     where n.id = c.id and c.apres is not null;

    return v_calendrier;
end;
$$;
revoke all on function public.choisir_calendrier(text) from public, anon;
grant execute on function public.choisir_calendrier(text) to authenticated;

-- 3. Conversion d'un compte élève vide : les périodes d'office ne comptent pas ----------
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
                where (t.eleve_id = v_eleve_id and t.calendrier is null)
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
            or exists (select 1 from public.trimestre t where t.eleve_id = v_eleve_id and t.calendrier is null)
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

commit;
