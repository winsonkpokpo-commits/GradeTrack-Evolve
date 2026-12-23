-- =============================================================================
-- 0040 — Équipe de direction (E1, cinquième tranche)
--
-- Chaque membre de l'administration d'un établissement a une fonction :
--   directeur   : tous les droits, dont le profil, les années et l'équipe ;
--   censeur     : classes, professeurs, élèves et notes ;
--   surveillant : consultation uniquement.
-- Le créateur de l'établissement est toujours directeur. Les membres actuels
-- le deviennent aussi : personne ne perd de droit.
--
-- Consultation seule : PostgREST exécute les lectures (GET et fonctions STABLE)
-- dans une transaction en lecture seule. Le surveillant n'est reconnu que dans
-- ces transactions-là ; dans une transaction d'écriture il n'a aucun droit.
-- Conséquence : une fonction qui lit pour l'administration doit être STABLE.
--
-- Rejouable. Aucune politique modifiée.
-- =============================================================================
begin;

-- 1. Fonction de chaque membre --------------------------------------------------------
alter table public.admin_etablissement_membre
    add column if not exists fonction text not null default 'directeur';
alter table public.admin_etablissement_membre
    drop constraint if exists admin_etablissement_membre_fonction_connue;
alter table public.admin_etablissement_membre
    add constraint admin_etablissement_membre_fonction_connue
    check (fonction in ('directeur', 'censeur', 'surveillant'));

-- 2. Droits -----------------------------------------------------------------------------
-- Fonction du compte connecté dans l'établissement ; null s'il n'en fait pas partie.
create or replace function public.ma_fonction_etablissement(p_etablissement_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select case
        when auth.uid() is null then null
        when public.is_admin_systeme() or exists (
            select 1 from public.etablissement e
            where e.id = p_etablissement_id and e.admin_utilisateur_id = auth.uid()
        ) then 'directeur'
        else (
            select m.fonction from public.admin_etablissement_membre m
            where m.etablissement_id = p_etablissement_id
              and m.utilisateur_id = auth.uid()
              and m.statut = 'actif'
        )
    end;
$$;
revoke all on function public.ma_fonction_etablissement(uuid) from public, anon;
grant execute on function public.ma_fonction_etablissement(uuid) to authenticated;

create or replace function public.is_establishment_admin(p_etablissement_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(
        case public.ma_fonction_etablissement(p_etablissement_id)
            when 'directeur' then true
            when 'censeur' then true
            when 'surveillant' then current_setting('transaction_read_only') = 'on'
        end, false);
$$;

-- Anciennes politiques « personnel de l'établissement » : même règle.
create or replace function public.can_manage_establishment(p_etab_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
    if public.is_admin_systeme() then return true; end if;
    if public.current_user_role() in ('professeur', 'admin_etablissement') then
        return public.is_establishment_admin(p_etab_id)
            or exists (
                select 1 from public.professeur p
                where p.utilisateur_id = auth.uid() and p.etablissement_id = p_etab_id
            );
    end if;
    return false;
end;
$$;

-- Valider une entrée, gérer le code et la liste : jamais le surveillant, même en
-- lecture. Il ne voit donc ni les demandes d'entrée ni les dates de naissance.
create or replace function public.peut_valider_entree_classe(p_classe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select auth.uid() is not null and (
        exists (
            select 1 from public.classe c
            where c.id = p_classe_id
              and public.ma_fonction_etablissement(c.etablissement_id) in ('directeur', 'censeur')
        )
        or exists (
            select 1
            from public.professeur_classe pc
            join public.professeur p
              on p.id = pc.professeur_id and p.etablissement_id = pc.etablissement_id
            where pc.classe_id = p_classe_id
              and pc.est_principal
              and p.utilisateur_id = auth.uid()
        )
    );
$$;

-- Années scolaires : toute la direction les consulte, le directeur les modifie.
create or replace function public.exiger_admin_annee(p_etablissement_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_fonction text := public.ma_fonction_etablissement(p_etablissement_id);
begin
    if v_fonction is null
       or (v_fonction <> 'directeur' and current_setting('transaction_read_only') <> 'on') then
        raise exception 'Réservé au directeur de l''établissement.'
            using errcode = 'PT403', detail = 'annee_reservee_admin';
    end if;
end;
$$;
revoke all on function public.exiger_admin_annee(uuid) from public, anon, authenticated;

create or replace function public.exiger_directeur(p_etablissement_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if public.ma_fonction_etablissement(p_etablissement_id) is distinct from 'directeur' then
        raise exception 'Réservé au directeur de l''établissement.'
            using errcode = 'PT403', detail = 'direction_reservee';
    end if;
end;
$$;
revoke all on function public.exiger_directeur(uuid) from public, anon, authenticated;

-- 3. Établissements administrés, avec ma fonction ------------------------------------
drop function if exists public.lister_etablissements_admin();
create function public.lister_etablissements_admin()
returns table (
    id uuid,
    nom text,
    ville text,
    type_etablissement text,
    pays text,
    departement text,
    commune text,
    calendrier text,
    fonction text
)
language sql
stable
security definer
set search_path = ''
as $$
    select e.id, e.nom, e.ville, e.type_etablissement,
           e.pays, e.departement, e.commune, e.calendrier,
           public.ma_fonction_etablissement(e.id)
    from public.etablissement e
    where auth.uid() is not null
      and public.is_establishment_admin(e.id)
    order by e.nom, e.ville;
$$;
revoke all on function public.lister_etablissements_admin() from public, anon;
grant execute on function public.lister_etablissements_admin() to authenticated;

-- 4. Profil : le directeur seulement -----------------------------------------------
create or replace function public.modifier_profil_etablissement(
    p_etablissement_id uuid,
    p_nom text,
    p_ville text,
    p_type_etablissement text,
    p_departement text,
    p_commune text,
    p_calendrier text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    if public.ma_fonction_etablissement(p_etablissement_id) is distinct from 'directeur' then
        raise exception 'Seul le directeur de l''établissement peut modifier son profil.'
            using errcode = '42501';
    end if;
    if char_length(btrim(coalesce(p_nom, ''))) not between 2 and 160
       or char_length(btrim(coalesce(p_ville, ''))) not between 2 and 120
       or char_length(btrim(coalesce(p_type_etablissement, ''))) not between 2 and 40
       or char_length(btrim(coalesce(p_departement, ''))) > 80
       or char_length(btrim(coalesce(p_commune, ''))) > 80
       or coalesce(p_calendrier, '') not in ('trimestre', 'semestre')
    then
        raise exception 'Les informations du profil sont invalides.' using errcode = '22023';
    end if;

    update public.etablissement
       set nom = btrim(p_nom),
           ville = btrim(p_ville),
           type_etablissement = btrim(p_type_etablissement),
           departement = nullif(btrim(coalesce(p_departement, '')), ''),
           commune = nullif(btrim(coalesce(p_commune, '')), ''),
           calendrier = p_calendrier
     where id = p_etablissement_id;

    if not found then
        raise exception 'Établissement introuvable.' using errcode = 'P0002';
    end if;
end;
$$;

-- 5. Demandes d'accès : le directeur choisit la fonction ------------------------------
create or replace function public.lister_demandes_admin_a_traiter()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    utilisateur_id uuid,
    email text,
    nom text,
    prenom text,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select d.id, d.etablissement_id, e.nom, u.id, u.email, u.nom, u.prenom, d.created_at
    from public.demande_admin_etablissement d
    join public.etablissement e on e.id = d.etablissement_id
    join public.utilisateur u on u.id = d.utilisateur_id
    where d.statut = 'en_attente'
      and public.ma_fonction_etablissement(d.etablissement_id) = 'directeur'
    order by d.created_at
$$;

create or replace function public.traiter_demande_direction(
    p_demande_id uuid,
    p_approuver boolean,
    p_fonction text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_demande public.demande_admin_etablissement%rowtype;
begin
    select d.* into v_demande
    from public.demande_admin_etablissement d
    where d.id = p_demande_id and d.statut = 'en_attente'
    for update;
    if not found then
        raise exception 'Demande introuvable.'
            using errcode = 'PT404', detail = 'demande_introuvable';
    end if;
    perform public.exiger_directeur(v_demande.etablissement_id);
    if v_demande.utilisateur_id = auth.uid() then
        raise exception 'Demande personnelle.' using errcode = 'PT409', detail = 'soi_meme';
    end if;
    if p_approuver is null or (p_approuver
       and coalesce(p_fonction, '') not in ('directeur', 'censeur', 'surveillant')) then
        raise exception 'Fonction inconnue.'
            using errcode = 'PT422', detail = 'fonction_invalide';
    end if;
    -- La personne a pu entrer ailleurs, ou devenir professeur, depuis sa demande.
    if p_approuver and not exists (
        select 1 from public.utilisateur u
        where u.id = v_demande.utilisateur_id
          and u.role::text in ('eleve', 'admin_etablissement')
    ) then
        raise exception 'Compte déjà utilisé autrement.'
            using errcode = 'PT409', detail = 'compte_indisponible';
    end if;

    update public.demande_admin_etablissement
       set statut = case when p_approuver then 'acceptee' else 'refusee' end,
           decidee_par_utilisateur_id = auth.uid(),
           decidee_le = now()
     where id = p_demande_id;

    if p_approuver then
        insert into public.admin_etablissement_membre (
            etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction
        )
        values (v_demande.etablissement_id, v_demande.utilisateur_id, auth.uid(), p_fonction)
        on conflict (etablissement_id, utilisateur_id)
        do update set statut = 'actif',
                      fonction = excluded.fonction,
                      approuve_par_utilisateur_id = excluded.approuve_par_utilisateur_id;

        update public.utilisateur
           set role = 'admin_etablissement'::public.role_utilisateur
         where id = v_demande.utilisateur_id;
        delete from public.admin_etablissement_onboarding
         where utilisateur_id = v_demande.utilisateur_id;
    end if;
end;
$$;
revoke all on function public.traiter_demande_direction(uuid, boolean, text) from public, anon;
grant execute on function public.traiter_demande_direction(uuid, boolean, text) to authenticated;

-- Ancienne entrée, encore appelée par l'API tant qu'elle n'est pas redéployée.
create or replace function public.traiter_demande_admin_etablissement(
    p_demande_id uuid,
    p_approuver boolean
)
returns void
language sql
security definer
set search_path = ''
as $$
    select public.traiter_demande_direction(p_demande_id, p_approuver, 'directeur');
$$;

-- 6. Équipe -------------------------------------------------------------------------------
-- Les adresses e-mail ne sont montrées qu'au directeur.
create or replace function public.lister_equipe_direction(p_etablissement_id uuid)
returns table (
    utilisateur_id uuid,
    nom text,
    prenom text,
    email text,
    fonction text,
    est_createur boolean,
    est_moi boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_fonction text := public.ma_fonction_etablissement(p_etablissement_id);
begin
    if v_fonction is null then
        raise exception 'Établissement non géré par ce compte.'
            using errcode = 'PT403', detail = 'etablissement_non_gere';
    end if;
    return query
    select u.id, u.nom::text, u.prenom::text,
           case when v_fonction = 'directeur' then u.email::text end,
           case when u.id = e.admin_utilisateur_id then 'directeur' else m.fonction end,
           u.id is not distinct from e.admin_utilisateur_id,
           u.id = auth.uid()
    from public.etablissement e
    join public.utilisateur u on true
    left join public.admin_etablissement_membre m
      on m.etablissement_id = e.id and m.utilisateur_id = u.id and m.statut = 'actif'
    where e.id = p_etablissement_id
      and (u.id = e.admin_utilisateur_id or m.id is not null)
    order by 6 desc, u.nom, u.prenom;
end;
$$;

-- p_fonction null : la personne quitte l'équipe.
create or replace function public.modifier_membre_direction(
    p_etablissement_id uuid,
    p_utilisateur_id uuid,
    p_fonction text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_createur uuid;
begin
    -- Verrou d'abord : deux directeurs ne peuvent pas se retirer l'un l'autre.
    select e.admin_utilisateur_id into v_createur
    from public.etablissement e where e.id = p_etablissement_id for update;
    perform public.exiger_directeur(p_etablissement_id);

    if p_fonction is not null and p_fonction not in ('directeur', 'censeur', 'surveillant') then
        raise exception 'Fonction inconnue.'
            using errcode = 'PT422', detail = 'fonction_invalide';
    end if;
    -- Il reste donc toujours au moins un directeur : celui qui agit.
    if p_utilisateur_id = auth.uid() then
        raise exception 'Modification de soi-même.' using errcode = 'PT409', detail = 'soi_meme';
    end if;
    if p_utilisateur_id = v_createur then
        raise exception 'Le créateur reste directeur.'
            using errcode = 'PT409', detail = 'createur_protege';
    end if;

    update public.admin_etablissement_membre
       set fonction = coalesce(p_fonction, fonction),
           statut = case when p_fonction is null then 'revoque' else statut end
     where etablissement_id = p_etablissement_id
       and utilisateur_id = p_utilisateur_id
       and statut = 'actif';
    if not found then
        raise exception 'Membre introuvable.'
            using errcode = 'PT404', detail = 'membre_introuvable';
    end if;

    -- Sans autre établissement, le compte redevient professeur s'il enseigne, sinon
    -- élève en attente d'établissement : il peut refaire une demande ailleurs.
    if p_fonction is null and not exists (
        select 1 from public.admin_etablissement_membre m
        where m.utilisateur_id = p_utilisateur_id and m.statut = 'actif'
    ) and not exists (
        select 1 from public.etablissement e where e.admin_utilisateur_id = p_utilisateur_id
    ) then
        if exists (select 1 from public.professeur p where p.utilisateur_id = p_utilisateur_id) then
            update public.utilisateur set role = 'professeur'::public.role_utilisateur
             where id = p_utilisateur_id and role::text = 'admin_etablissement';
        else
            update public.utilisateur set role = 'eleve'::public.role_utilisateur
             where id = p_utilisateur_id and role::text = 'admin_etablissement';
            insert into public.admin_etablissement_onboarding (utilisateur_id)
            values (p_utilisateur_id) on conflict do nothing;
        end if;
    end if;
end;
$$;

revoke all on function public.lister_equipe_direction(uuid) from public, anon;
revoke all on function public.modifier_membre_direction(uuid, uuid, text) from public, anon;
grant execute on function public.lister_equipe_direction(uuid) to authenticated;
grant execute on function public.modifier_membre_direction(uuid, uuid, text) to authenticated;

commit;
