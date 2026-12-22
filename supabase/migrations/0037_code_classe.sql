-- =============================================================================
-- 0037 — Code de classe et professeur principal (E1, deuxième tranche)
--
-- * Chaque classe peut avoir un code court. L'élève le saisit, voit la classe
--   et l'établissement, puis demande à entrer : c'est son consentement.
-- * L'admin de l'établissement ou le professeur principal accepte ou refuse.
--   Aucun accès aux données de l'élève avant cette validation.
-- * Le professeur principal est désigné par l'admin parmi les professeurs de
--   la classe.
--
-- Les deux nouvelles tables n'ont aucune politique RLS ni aucun droit direct :
-- tout passe par les fonctions ci-dessous.
-- Rejouable. Aucune politique existante modifiée.
-- =============================================================================

-- 1. Professeur principal ---------------------------------------------------------
alter table public.professeur_classe
    add column if not exists est_principal boolean not null default false;
create unique index if not exists professeur_classe_un_principal
    on public.professeur_classe (classe_id) where est_principal;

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
              and public.is_establishment_admin(c.etablissement_id)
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

create or replace function public.lister_professeurs_classe(p_classe_id uuid)
returns table (professeur_id uuid, nom text, prenom text, specialite text, est_principal boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or public.can_manage_class(p_classe_id) is not true then
        raise exception 'Classe non geree par ce compte.'
            using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return query
        select p.id, u.nom::text, u.prenom::text, p.specialite::text, pc.est_principal
        from public.professeur_classe pc
        join public.professeur p on p.id = pc.professeur_id
        join public.utilisateur u on u.id = p.utilisateur_id
        where pc.classe_id = p_classe_id
        order by pc.est_principal desc, u.nom, u.prenom;
end;
$$;

-- p_professeur_id nul : la classe n'a plus de professeur principal.
create or replace function public.designer_professeur_principal(
    p_classe_id uuid,
    p_professeur_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or not exists (
        select 1 from public.classe c
        where c.id = p_classe_id and public.is_establishment_admin(c.etablissement_id)
    ) then
        raise exception 'Seul un admin de l''etablissement designe le professeur principal.'
            using errcode = 'PT403', detail = 'designation_reservee_admin';
    end if;
    -- Verrou : deux designations simultanees ne se croisent pas.
    perform 1 from public.classe c where c.id = p_classe_id for update;

    if p_professeur_id is not null and not exists (
        select 1 from public.professeur_classe pc
        where pc.classe_id = p_classe_id and pc.professeur_id = p_professeur_id
    ) then
        raise exception 'Ce professeur n''enseigne pas dans la classe.'
            using errcode = 'PT422', detail = 'professeur_hors_classe';
    end if;

    update public.professeur_classe
       set est_principal = false
     where classe_id = p_classe_id and est_principal;
    if p_professeur_id is not null then
        update public.professeur_classe
           set est_principal = true
         where classe_id = p_classe_id and professeur_id = p_professeur_id;
    end if;
end;
$$;

-- 2. Tables -------------------------------------------------------------------------
create table if not exists public.code_classe (
    classe_id uuid primary key references public.classe (id) on delete cascade,
    code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
    created_at timestamptz not null default now()
);
comment on table public.code_classe is
    'Code actif d''une classe. Le supprimer ou le remplacer ferme l''ancien code.';

create table if not exists public.demande_classe (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    statut text not null default 'en_attente'
        check (statut in ('en_attente', 'acceptee', 'refusee', 'annulee')),
    created_at timestamptz not null default now(),
    traitee_le timestamptz,
    traitee_par_utilisateur_id uuid references public.utilisateur (id) on delete set null
);
comment on table public.demande_classe is
    'Demande d''un eleve d''entrer dans une classe avec son code ; valable 30 jours.';
create unique index if not exists demande_classe_une_en_attente
    on public.demande_classe (classe_id, eleve_id) where statut = 'en_attente';
create index if not exists demande_classe_eleve_idx
    on public.demande_classe (eleve_id, created_at desc);

alter table public.code_classe enable row level security;
alter table public.demande_classe enable row level security;
revoke all on public.code_classe, public.demande_classe from public, anon, authenticated;

-- 3. Code : lire, creer, fermer --------------------------------------------------------
create or replace function public.lire_code_classe(p_classe_id uuid)
returns table (code text, peut_valider boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or public.can_manage_class(p_classe_id) is not true then
        raise exception 'Classe non geree par ce compte.'
            using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return query
        select (select cc.code from public.code_classe cc where cc.classe_id = p_classe_id),
               public.peut_valider_entree_classe(p_classe_id);
end;
$$;

create or replace function public.renouveler_code_classe(p_classe_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    -- 32 signes, sans I, O, 0 ni 1 : lisibles au tableau.
    c_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    v_octets bytea;
    v_code text;
    v_position integer;
begin
    if public.peut_valider_entree_classe(p_classe_id) is not true then
        raise exception 'Code reserve a l''admin et au professeur principal.'
            using errcode = 'PT403', detail = 'validation_reservee';
    end if;
    loop
        v_octets := uuid_send(gen_random_uuid());
        v_code := '';
        -- Octets 6 et 8 d'un UUID v4 : bits fixes, donc ecartes.
        foreach v_position in array array[0, 1, 2, 3, 4, 5, 9, 10] loop
            v_code := v_code || substr(c_alphabet, get_byte(v_octets, v_position) % 32 + 1, 1);
        end loop;
        begin
            insert into public.code_classe as cc (classe_id, code)
            values (p_classe_id, v_code)
            on conflict (classe_id) do update set code = excluded.code, created_at = now();
            return v_code;
        exception when unique_violation then
            null; -- code deja pris par une autre classe : on retire
        end;
    end loop;
end;
$$;

create or replace function public.fermer_code_classe(p_classe_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if public.peut_valider_entree_classe(p_classe_id) is not true then
        raise exception 'Code reserve a l''admin et au professeur principal.'
            using errcode = 'PT403', detail = 'validation_reservee';
    end if;
    delete from public.code_classe where classe_id = p_classe_id;
end;
$$;

-- 4. Cote eleve ---------------------------------------------------------------------------
create or replace function public.apercu_code_classe(p_code text)
returns table (etablissement_nom text, ville text, classe_nom text, niveau text, annee_scolaire text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or public.current_user_role() <> 'eleve' then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403', detail = 'reserve_eleve';
    end if;
    return query
        select e.nom::text, e.ville::text, c.nom::text, c.niveau::text, c.annee_scolaire::text
        from public.code_classe cc
        join public.classe c on c.id = cc.classe_id
        join public.etablissement e on e.id = c.etablissement_id
        where cc.code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
    if not found then
        raise exception 'Code inconnu.' using errcode = 'PT404', detail = 'code_inconnu';
    end if;
end;
$$;

create or replace function public.demander_entree_classe(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve uuid;
    v_classe uuid;
    v_demande uuid;
begin
    if auth.uid() is null or public.current_user_role() <> 'eleve' then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403', detail = 'reserve_eleve';
    end if;
    if public.current_verified_email() is null then
        raise exception 'Adresse e-mail non verifiee.'
            using errcode = 'PT403', detail = 'email_non_verifie';
    end if;
    -- Verrou sur l'eleve : la limite ci-dessous tient aussi en cas de double envoi.
    select e.id into v_eleve from public.eleve e where e.utilisateur_id = auth.uid() for update;
    if v_eleve is null then
        raise exception 'Reserve aux eleves.' using errcode = 'PT403', detail = 'reserve_eleve';
    end if;
    select cc.classe_id into v_classe
      from public.code_classe cc
     where cc.code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
    if v_classe is null then
        raise exception 'Code inconnu.' using errcode = 'PT404', detail = 'code_inconnu';
    end if;
    if exists (
        select 1
        from public.inscription_eleve_classe i
        join public.liaison_eleve_etablissement l on l.id = i.liaison_id
        where i.classe_id = v_classe and i.statut = 'actif'
          and l.eleve_id = v_eleve and l.statut = 'actif'
    ) then
        raise exception 'Deja dans la classe.' using errcode = 'PT409', detail = 'deja_inscrit';
    end if;

    -- Une demande de plus de 30 jours ne vaut plus consentement.
    update public.demande_classe
       set statut = 'annulee', traitee_le = now()
     where eleve_id = v_eleve and statut = 'en_attente'
       and created_at <= now() - interval '30 days';
    if exists (
        select 1 from public.demande_classe d
        where d.eleve_id = v_eleve and d.classe_id = v_classe and d.statut = 'en_attente'
    ) then
        raise exception 'Demande deja envoyee.' using errcode = 'PT409', detail = 'deja_demande';
    end if;
    if (select count(*) from public.demande_classe d
         where d.eleve_id = v_eleve and d.statut = 'en_attente') >= 3 then
        raise exception 'Trop de demandes en attente.'
            using errcode = 'PT409', detail = 'trop_de_demandes';
    end if;

    insert into public.demande_classe (classe_id, eleve_id)
    values (v_classe, v_eleve)
    returning id into v_demande;
    return v_demande;
end;
$$;

create or replace function public.lister_mes_demandes_classe()
returns table (id uuid, etablissement_nom text, classe_nom text, statut text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
    -- Les demandes en attente, et la derniere semaine de refus.
    select d.id, e.nom::text, c.nom::text, d.statut, d.created_at
    from public.demande_classe d
    join public.eleve el on el.id = d.eleve_id
    join public.classe c on c.id = d.classe_id
    join public.etablissement e on e.id = c.etablissement_id
    where el.utilisateur_id = auth.uid()
      and (
        (d.statut = 'en_attente' and d.created_at > now() - interval '30 days')
        or (d.statut = 'refusee' and d.traitee_le > now() - interval '7 days')
      )
    order by d.created_at desc;
$$;

create or replace function public.annuler_demande_classe(p_demande_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.demande_classe d
       set statut = 'annulee', traitee_le = now()
      from public.eleve e
     where d.id = p_demande_id
       and e.id = d.eleve_id
       and e.utilisateur_id = auth.uid()
       and d.statut = 'en_attente';
    if not found then
        raise exception 'Demande introuvable.'
            using errcode = 'PT404', detail = 'demande_introuvable';
    end if;
end;
$$;

-- 5. Cote etablissement -----------------------------------------------------------------------
create or replace function public.lister_demandes_classe(p_classe_id uuid)
returns table (id uuid, nom text, prenom text, email text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if public.peut_valider_entree_classe(p_classe_id) is not true then
        raise exception 'Demandes reservees a l''admin et au professeur principal.'
            using errcode = 'PT403', detail = 'validation_reservee';
    end if;
    return query
        select d.id, u.nom::text, u.prenom::text, u.email::text, d.created_at
        from public.demande_classe d
        join public.eleve e on e.id = d.eleve_id
        join public.utilisateur u on u.id = e.utilisateur_id
        where d.classe_id = p_classe_id
          and d.statut = 'en_attente'
          and d.created_at > now() - interval '30 days'
        order by d.created_at;
end;
$$;

create or replace function public.traiter_demande_classe(p_demande_id uuid, p_accepter boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_demande public.demande_classe%rowtype;
    v_etablissement uuid;
    v_liaison uuid;
begin
    if p_accepter is null then
        raise exception 'Decision manquante.' using errcode = 'PT422', detail = 'decision_manquante';
    end if;
    select d.* into v_demande from public.demande_classe d where d.id = p_demande_id for update;
    -- Meme reponse pour une demande absente ou d'une autre classe.
    if not found or public.peut_valider_entree_classe(v_demande.classe_id) is not true then
        raise exception 'Demande introuvable.'
            using errcode = 'PT404', detail = 'demande_introuvable';
    end if;
    if v_demande.statut <> 'en_attente'
       or v_demande.created_at <= now() - interval '30 days' then
        raise exception 'Demande deja traitee ou expiree.'
            using errcode = 'PT409', detail = 'demande_close';
    end if;

    if p_accepter then
        select c.etablissement_id into v_etablissement
          from public.classe c where c.id = v_demande.classe_id;
        insert into public.liaison_eleve_etablissement (
            eleve_id, etablissement_id, statut, date_debut, date_fin
        )
        values (v_demande.eleve_id, v_etablissement, 'actif', current_date, null)
        on conflict (eleve_id, etablissement_id) do update
            set statut = 'actif', date_fin = null, updated_at = now()
        returning id into v_liaison;
        insert into public.inscription_eleve_classe (liaison_id, classe_id, etablissement_id, statut)
        values (v_liaison, v_demande.classe_id, v_etablissement, 'actif')
        on conflict (liaison_id, classe_id) where statut = 'actif' do nothing;
    end if;

    update public.demande_classe
       set statut = case when p_accepter then 'acceptee' else 'refusee' end,
           traitee_le = now(),
           traitee_par_utilisateur_id = auth.uid()
     where id = v_demande.id;
end;
$$;

-- 6. Droits d'execution -------------------------------------------------------------------------
do $$
declare
    v_fonction text;
begin
    foreach v_fonction in array array[
        'peut_valider_entree_classe(uuid)',
        'lister_professeurs_classe(uuid)',
        'designer_professeur_principal(uuid, uuid)',
        'lire_code_classe(uuid)',
        'renouveler_code_classe(uuid)',
        'fermer_code_classe(uuid)',
        'apercu_code_classe(text)',
        'demander_entree_classe(text)',
        'lister_mes_demandes_classe()',
        'annuler_demande_classe(uuid)',
        'lister_demandes_classe(uuid)',
        'traiter_demande_classe(uuid, boolean)'
    ] loop
        execute format('revoke all on function public.%s from public, anon', v_fonction);
        execute format('grant execute on function public.%s to authenticated', v_fonction);
    end loop;
end;
$$;
