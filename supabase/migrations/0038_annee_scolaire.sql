-- =============================================================================
-- 0038 — Années scolaires et passage de classe (E1)
--
-- * Une année par établissement (« 2026-2027 »), une seule en cours, découpée en
--   périodes communes à toutes ses classes.
-- * ouvrir_annee_scolaire : première année ; rattache les classes existantes et
--   crée les périodes de celles qui n'en ont pas.
-- * passer_annee_scolaire : clôt l'année en cours, reconduit chaque classe
--   (matières, coefficients, professeurs, types d'évaluation) dans la suivante
--   et inscrit chaque élève dans la classe choisie par l'administration.
-- * Une année close reste consultable et ne se modifie plus.
-- * Une classe créée pendant une année y est rattachée d'office.
--
-- Accès par fonctions uniquement : aucune politique sur les nouvelles tables.
-- Rejouable.
-- =============================================================================

-- 1. Tables ----------------------------------------------------------------------
create table if not exists public.annee_scolaire (
    id uuid primary key default gen_random_uuid(),
    etablissement_id uuid not null references public.etablissement (id) on delete cascade,
    libelle text not null
        check (
            libelle ~ '^20[0-9]{2}-20[0-9]{2}$'
            and right(libelle, 4)::integer = left(libelle, 4)::integer + 1
        ),
    statut text not null default 'en_cours' check (statut in ('en_cours', 'close')),
    close_le timestamptz,
    created_at timestamptz not null default now(),
    constraint annee_scolaire_unique unique (etablissement_id, libelle),
    constraint annee_scolaire_id_etablissement_unique unique (id, etablissement_id),
    constraint annee_scolaire_cloture_coherente check ((statut = 'close') = (close_le is not null))
);
comment on table public.annee_scolaire is
    'Année scolaire d''un établissement ; une seule en cours à la fois.';
create unique index if not exists annee_scolaire_en_cours_unique
    on public.annee_scolaire (etablissement_id) where statut = 'en_cours';

create table if not exists public.annee_periode (
    id uuid primary key default gen_random_uuid(),
    annee_id uuid not null references public.annee_scolaire (id) on delete cascade,
    rang smallint not null check (rang between 1 and 3),
    nom text not null check (char_length(btrim(nom)) between 1 and 80),
    date_debut date not null,
    date_fin date not null,
    constraint annee_periode_rang_unique unique (annee_id, rang),
    constraint annee_periode_dates check (date_debut < date_fin)
);
comment on table public.annee_periode is
    'Trimestres ou semestres d''une année, recopiés dans chaque classe.';

alter table public.annee_scolaire enable row level security;
alter table public.annee_periode enable row level security;
revoke all on table public.annee_scolaire, public.annee_periode from public, anon, authenticated;

alter table public.classe
    add column if not exists annee_id uuid,
    add column if not exists annee_close boolean not null default false;
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'classe_annee_fk' and conrelid = 'public.classe'::regclass
    ) then
        alter table public.classe
            add constraint classe_annee_fk
            foreign key (annee_id, etablissement_id)
            references public.annee_scolaire (id, etablissement_id);
    end if;
end;
$$;
comment on column public.classe.annee_close is
    'Vrai quand l''année de la classe est close : la classe se consulte sans se modifier.';
create index if not exists classe_annee_idx on public.classe (annee_id);

alter table public.trimestre
    add column if not exists annee_periode_id uuid
        references public.annee_periode (id) on delete set null;
comment on column public.trimestre.annee_periode_id is
    'Période de l''année dont vient cette ligne ; NULL pour une période créée à la main.';

-- 2. Rattachement d'office des classes ---------------------------------------------
create or replace function public.copier_periodes_annee(p_classe_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
    insert into public.trimestre (classe_id, nom, date_debut, date_fin, annee_periode_id)
    select c.id, p.nom, p.date_debut, p.date_fin, p.id
      from public.classe c
      join public.annee_periode p on p.annee_id = c.annee_id
     where c.id = p_classe_id
       and not exists (select 1 from public.trimestre t where t.classe_id = c.id)
     order by p.rang;
$$;
revoke all on function public.copier_periodes_annee(uuid) from public, anon, authenticated;

create or replace function public.classe_rattacher_annee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_annee public.annee_scolaire%rowtype;
begin
    -- Jamais de rattachement choisi par l'appelant.
    new.annee_id := null;
    new.annee_close := false;
    select a.* into v_annee
      from public.annee_scolaire a
     where a.etablissement_id = new.etablissement_id
       and a.statut = 'en_cours';
    if found then
        new.annee_id := v_annee.id;
        new.annee_scolaire := v_annee.libelle;
    end if;
    return new;
end;
$$;
drop trigger if exists trg_classe_rattacher_annee on public.classe;
create trigger trg_classe_rattacher_annee
    before insert on public.classe
    for each row execute function public.classe_rattacher_annee();

create or replace function public.classe_copier_periodes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.copier_periodes_annee(new.id);
    return null;
end;
$$;
drop trigger if exists trg_classe_copier_periodes on public.classe;
create trigger trg_classe_copier_periodes
    after insert on public.classe
    for each row execute function public.classe_copier_periodes();

-- Seules les fonctions ci-dessous changent l'année d'une classe. SECURITY INVOKER :
-- current_user distingue une requête directe d'un appel de fonction.
create or replace function public.classe_proteger_annee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user in ('authenticated', 'anon') then
        if old.annee_close then
            raise exception 'L''année de cette classe est close.'
                using errcode = 'PT409', detail = 'annee_close';
        end if;
        new.annee_id := old.annee_id;
        new.annee_close := old.annee_close;
        if old.annee_id is not null then
            new.annee_scolaire := old.annee_scolaire;
        end if;
    end if;
    return new;
end;
$$;
drop trigger if exists trg_classe_proteger_annee on public.classe;
create trigger trg_classe_proteger_annee
    before update on public.classe
    for each row execute function public.classe_proteger_annee();

-- 3. Une année close ne se modifie plus --------------------------------------------
create or replace function public.refuser_annee_close()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classes uuid[] := '{}';
begin
    if tg_op <> 'INSERT' then
        v_classes := v_classes || old.classe_id;
    end if;
    if tg_op <> 'DELETE' then
        v_classes := v_classes || new.classe_id;
    end if;
    if exists (
        select 1 from public.classe c where c.id = any (v_classes) and c.annee_close
    ) then
        raise exception 'L''année de cette classe est close.'
            using errcode = 'PT409', detail = 'annee_close';
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

do $$
declare
    v_table text;
begin
    foreach v_table in array array[
        'maquette_pedagogique', 'trimestre', 'emploi_du_temps', 'type_evaluation_classe'
    ] loop
        execute format('drop trigger if exists trg_refuser_annee_close on public.%I', v_table);
        execute format(
            'create trigger trg_refuser_annee_close before insert or update or delete on public.%I
             for each row execute function public.refuser_annee_close()', v_table);
    end loop;
    foreach v_table in array array[
        'code_classe', 'demande_classe', 'invitation_professeur',
        'invitation_eleve_etablissement', 'inscription_eleve_classe', 'professeur_classe'
    ] loop
        execute format('drop trigger if exists trg_refuser_annee_close on public.%I', v_table);
        execute format(
            'create trigger trg_refuser_annee_close before insert on public.%I
             for each row execute function public.refuser_annee_close()', v_table);
    end loop;
end;
$$;

-- 4. Lecture des années closes -------------------------------------------------------
-- « ancien » : inscription terminée par un passage d'année. La liaison de l'élève
-- doit rester active : quitter l'établissement coupe aussi l'accès à l'historique.
-- can_write_school_note exige toujours « actif » : les notes closes sont figées.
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
        or public.is_parent_of_student(p_eleve_id)
        or (
            p_inscription_id is not null
            and exists (
                select 1
                from public.inscription_eleve_classe i
                join public.liaison_eleve_etablissement l
                  on l.id = i.liaison_id
                 and l.etablissement_id = i.etablissement_id
                where i.id = p_inscription_id
                  and i.statut in ('actif', 'ancien')
                  and l.statut = 'actif'
                  and (l.date_fin is null or l.date_fin >= current_date)
                  and l.eleve_id = p_eleve_id
                  and public.can_manage_class(i.classe_id)
            )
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
              and i.statut in ('actif', 'ancien')
              and l.statut = 'actif'
              and (l.date_fin is null or l.date_fin >= current_date)
              and l.eleve_id = public.current_eleve_id()
        );
$$;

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
    select i.id, i.liaison_id, l.eleve_id, u.nom, u.prenom, u.email, i.date_debut
      from public.inscription_eleve_classe i
      join public.liaison_eleve_etablissement l
        on l.id = i.liaison_id
       and l.etablissement_id = i.etablissement_id
      join public.eleve e on e.id = l.eleve_id
      join public.utilisateur u on u.id = e.utilisateur_id
     where i.classe_id = p_classe_id
       and i.statut in ('actif', 'ancien')
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date)
     order by u.nom, u.prenom, u.email;
end;
$$;

-- Le type de retour change : suppression puis création.
drop function if exists public.lister_classes_scolaires_gerees();
create function public.lister_classes_scolaires_gerees()
returns table (
    id uuid,
    etablissement_id uuid,
    etablissement_nom text,
    nom text,
    niveau text,
    annee_scolaire text,
    serie text,
    annee_close boolean
)
language sql
stable
security definer
set search_path = ''
as $$
    select c.id, c.etablissement_id, e.nom, c.nom, c.niveau, c.annee_scolaire,
           c.serie, c.annee_close
      from public.classe c
      join public.etablissement e on e.id = c.etablissement_id
     where auth.uid() is not null
       and public.can_manage_class(c.id)
     order by c.annee_close, e.nom, c.annee_scolaire desc nulls last, c.nom;
$$;
revoke all on function public.lister_classes_scolaires_gerees() from public, anon;
grant execute on function public.lister_classes_scolaires_gerees() to authenticated;

-- 5. Fonctions de l'administration ----------------------------------------------------
create or replace function public.exiger_admin_annee(p_etablissement_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null
       or public.is_establishment_admin(p_etablissement_id) is not true then
        raise exception 'Réservé à l''administration de l''établissement.'
            using errcode = 'PT403', detail = 'annee_reservee_admin';
    end if;
end;
$$;
revoke all on function public.exiger_admin_annee(uuid) from public, anon, authenticated;

-- Contrôle et écrit les périodes : 2 ou 3, dans l'ordre, sans chevauchement, dans
-- les deux années civiles du libellé. Met à jour celles qui existent déjà.
create or replace function public.ecrire_periodes_annee(p_annee_id uuid, p_periodes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_libelle text;
    v_nombre integer;
    v_ligne record;
    v_fin date;
begin
    select a.libelle into v_libelle from public.annee_scolaire a where a.id = p_annee_id;
    if jsonb_typeof(p_periodes) is distinct from 'array'
       or jsonb_array_length(p_periodes) not in (2, 3) then
        raise exception 'Périodes invalides.' using errcode = 'PT422', detail = 'periodes_invalides';
    end if;
    v_nombre := jsonb_array_length(p_periodes);
    if exists (select 1 from public.annee_periode p where p.annee_id = p_annee_id)
       and (select count(*) from public.annee_periode p where p.annee_id = p_annee_id) <> v_nombre then
        raise exception 'Le nombre de périodes ne change pas en cours d''année.'
            using errcode = 'PT422', detail = 'periodes_nombre';
    end if;

    begin
        for v_ligne in
            select x.ordinality::smallint as rang,
                   btrim(x.value ->> 'nom') as nom,
                   (x.value ->> 'date_debut')::date as date_debut,
                   (x.value ->> 'date_fin')::date as date_fin
              from jsonb_array_elements(p_periodes) with ordinality x
             order by x.ordinality
        loop
            if char_length(coalesce(v_ligne.nom, '')) not between 1 and 80
               or v_ligne.date_debut is null or v_ligne.date_fin is null
               or v_ligne.date_debut >= v_ligne.date_fin
               or v_ligne.date_debut <= v_fin
               or extract(year from v_ligne.date_debut) < left(v_libelle, 4)::integer
               or extract(year from v_ligne.date_fin) > right(v_libelle, 4)::integer then
                raise exception 'periode' using errcode = '22023';
            end if;
            v_fin := v_ligne.date_fin;
            insert into public.annee_periode (annee_id, rang, nom, date_debut, date_fin)
            values (p_annee_id, v_ligne.rang, v_ligne.nom, v_ligne.date_debut, v_ligne.date_fin)
            on conflict (annee_id, rang) do update
                set nom = excluded.nom,
                    date_debut = excluded.date_debut,
                    date_fin = excluded.date_fin;
        end loop;
    exception
        when invalid_parameter_value or invalid_datetime_format or datetime_field_overflow then
            raise exception 'Périodes invalides.'
                using errcode = 'PT422', detail = 'periodes_invalides';
    end;
end;
$$;
revoke all on function public.ecrire_periodes_annee(uuid, jsonb) from public, anon, authenticated;

create or replace function public.creer_annee_scolaire(p_etablissement_id uuid, p_libelle text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id uuid;
begin
    if coalesce(p_libelle, '') !~ '^20[0-9]{2}-20[0-9]{2}$'
       or right(p_libelle, 4)::integer <> left(p_libelle, 4)::integer + 1 then
        raise exception 'Année invalide.' using errcode = 'PT422', detail = 'annee_invalide';
    end if;
    if exists (
        select 1 from public.annee_scolaire a
         where a.etablissement_id = p_etablissement_id and a.libelle >= p_libelle
    ) then
        raise exception 'Année déjà passée.' using errcode = 'PT409', detail = 'annee_deja_creee';
    end if;
    insert into public.annee_scolaire (etablissement_id, libelle)
    values (p_etablissement_id, p_libelle)
    returning id into v_id;
    return v_id;
end;
$$;
revoke all on function public.creer_annee_scolaire(uuid, text) from public, anon, authenticated;

create or replace function public.lister_annees_scolaires(p_etablissement_id uuid)
returns table (id uuid, libelle text, statut text, nombre_classes integer, periodes jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.exiger_admin_annee(p_etablissement_id);
    return query
    select a.id, a.libelle, a.statut,
           (select count(*)::integer from public.classe c where c.annee_id = a.id),
           coalesce((
               select jsonb_agg(jsonb_build_object(
                          'nom', p.nom, 'date_debut', p.date_debut, 'date_fin', p.date_fin
                      ) order by p.rang)
                 from public.annee_periode p where p.annee_id = a.id
           ), '[]'::jsonb)
      from public.annee_scolaire a
     where a.etablissement_id = p_etablissement_id
     order by a.libelle desc;
end;
$$;

-- Première année : rattache les classes existantes. Renvoie leur nombre.
create or replace function public.ouvrir_annee_scolaire(
    p_etablissement_id uuid, p_libelle text, p_periodes jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_annee_id uuid;
    v_classe uuid;
    v_nombre integer := 0;
begin
    perform public.exiger_admin_annee(p_etablissement_id);
    perform 1 from public.etablissement e where e.id = p_etablissement_id for update;
    if exists (
        select 1 from public.annee_scolaire a
         where a.etablissement_id = p_etablissement_id and a.statut = 'en_cours'
    ) then
        raise exception 'Une année est déjà en cours.'
            using errcode = 'PT409', detail = 'annee_en_cours';
    end if;
    v_annee_id := public.creer_annee_scolaire(p_etablissement_id, p_libelle);
    perform public.ecrire_periodes_annee(v_annee_id, p_periodes);

    for v_classe in
        update public.classe c
           set annee_id = v_annee_id, annee_scolaire = p_libelle
         where c.etablissement_id = p_etablissement_id
           and c.annee_id is null
        returning c.id
    loop
        perform public.copier_periodes_annee(v_classe);
        v_nombre := v_nombre + 1;
    end loop;
    return v_nombre;
end;
$$;

-- Dates de l'année en cours, répercutées dans toutes ses classes.
create or replace function public.modifier_periodes_annee(p_annee_id uuid, p_periodes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_annee public.annee_scolaire%rowtype;
begin
    select a.* into v_annee from public.annee_scolaire a where a.id = p_annee_id for update;
    perform public.exiger_admin_annee(v_annee.etablissement_id);
    if v_annee.statut <> 'en_cours' then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
    perform public.ecrire_periodes_annee(p_annee_id, p_periodes);
    update public.trimestre t
       set nom = p.nom, date_debut = p.date_debut, date_fin = p.date_fin
      from public.annee_periode p
     where p.annee_id = p_annee_id
       and t.annee_periode_id = p.id;
end;
$$;

-- Élèves à répartir : inscriptions actives des classes de l'année en cours.
create or replace function public.lister_eleves_passage(p_etablissement_id uuid)
returns table (inscription_id uuid, classe_id uuid, nom text, prenom text, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.exiger_admin_annee(p_etablissement_id);
    return query
    select i.id, i.classe_id, u.nom::text, u.prenom::text, u.email::text
      from public.annee_scolaire a
      join public.classe c on c.annee_id = a.id
      join public.inscription_eleve_classe i on i.classe_id = c.id and i.statut = 'actif'
      join public.liaison_eleve_etablissement l on l.id = i.liaison_id
      join public.eleve e on e.id = l.eleve_id
      join public.utilisateur u on u.id = e.utilisateur_id
     where a.etablissement_id = p_etablissement_id
       and a.statut = 'en_cours'
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date)
     order by c.nom, u.nom, u.prenom, u.email;
end;
$$;

-- p_destinations : [{"inscription_id": …, "classe_id": … | null}], une entrée par
-- élève de lister_eleves_passage. classe_id désigne une classe de l'année en
-- cours ; l'élève entre dans sa reconduction. null : sans classe pour l'instant.
create or replace function public.passer_annee_scolaire(
    p_etablissement_id uuid, p_libelle text, p_periodes jsonb, p_destinations jsonb
)
returns table (classes_reconduites integer, eleves_inscrits integer, eleves_sans_classe integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_ancienne uuid;
    v_nouvelle uuid;
    v_classe public.classe%rowtype;
    v_classe_id uuid;
    v_classes jsonb := '{}'::jsonb;
    v_choix record;
    v_inscriptions uuid[];
begin
    perform public.exiger_admin_annee(p_etablissement_id);
    perform 1 from public.etablissement e where e.id = p_etablissement_id for update;
    select a.id into v_ancienne
      from public.annee_scolaire a
     where a.etablissement_id = p_etablissement_id and a.statut = 'en_cours'
     for update;
    if not found then
        raise exception 'Aucune année en cours.'
            using errcode = 'PT409', detail = 'aucune_annee_en_cours';
    end if;
    -- Bloque les entrées en classe pendant le passage (clé étrangère sur classe).
    perform 1 from public.classe c where c.annee_id = v_ancienne for update;

    -- La liste reçue doit être exactement celle des élèves actuels.
    select coalesce(array_agg(e.inscription_id), '{}') into v_inscriptions
      from public.lister_eleves_passage(p_etablissement_id) e;
    if jsonb_typeof(p_destinations) is distinct from 'array' then
        raise exception 'Répartition invalide.'
            using errcode = 'PT422', detail = 'destination_invalide';
    end if;
    if (select count(*) from jsonb_array_elements(p_destinations)) <> cardinality(v_inscriptions)
       or exists (
           select unnest(v_inscriptions)
           except
           select (d.value ->> 'inscription_id')::uuid from jsonb_array_elements(p_destinations) d
       ) then
        raise exception 'La liste des élèves a changé.'
            using errcode = 'PT409', detail = 'effectif_change';
    end if;
    if exists (
        select 1 from jsonb_array_elements(p_destinations) d
         where d.value ->> 'classe_id' is not null
           and not exists (
               select 1 from public.classe c
                where c.id = (d.value ->> 'classe_id')::uuid and c.annee_id = v_ancienne
           )
    ) then
        raise exception 'Classe de destination invalide.'
            using errcode = 'PT422', detail = 'destination_invalide';
    end if;

    -- Clôture : codes fermés, demandes et invitations en attente annulées.
    delete from public.code_classe cc
     using public.classe c where c.id = cc.classe_id and c.annee_id = v_ancienne;
    update public.demande_classe d set statut = 'annulee', traitee_le = now()
      from public.classe c
     where c.id = d.classe_id and c.annee_id = v_ancienne and d.statut = 'en_attente';
    update public.invitation_professeur i set statut = 'annulee', decidee_le = now()
      from public.classe c
     where c.id = i.classe_id and c.annee_id = v_ancienne and i.statut = 'en_attente';
    update public.invitation_eleve_etablissement i set statut = 'annulee', annulee_le = now()
      from public.classe c
     where c.id = i.classe_id and c.annee_id = v_ancienne and i.statut = 'en_attente';
    update public.inscription_eleve_classe i
       set statut = 'ancien', date_fin = greatest(i.date_debut, current_date)
      from public.classe c
     where c.id = i.classe_id and c.annee_id = v_ancienne and i.statut = 'actif';
    update public.annee_scolaire a set statut = 'close', close_le = now() where a.id = v_ancienne;

    -- Nouvelle année : les classes insérées s'y rattachent et reçoivent ses périodes.
    v_nouvelle := public.creer_annee_scolaire(p_etablissement_id, p_libelle);
    perform public.ecrire_periodes_annee(v_nouvelle, p_periodes);

    classes_reconduites := 0;
    for v_classe in
        select c.* from public.classe c where c.annee_id = v_ancienne order by c.nom
    loop
        insert into public.classe (etablissement_id, nom, niveau, serie)
        values (p_etablissement_id, v_classe.nom, v_classe.niveau, v_classe.serie)
        returning id into v_classe_id;
        v_classes := v_classes || jsonb_build_object(v_classe.id::text, v_classe_id);

        insert into public.maquette_pedagogique (
            etablissement_id, classe_id, matiere_id, annee_scolaire, coefficient, objectifs
        )
        select m.etablissement_id, v_classe_id, m.matiere_id, p_libelle, m.coefficient, m.objectifs
          from public.maquette_pedagogique m where m.classe_id = v_classe.id;
        insert into public.professeur_classe (
            professeur_id, classe_id, etablissement_id, est_principal
        )
        select pc.professeur_id, v_classe_id, pc.etablissement_id, pc.est_principal
          from public.professeur_classe pc where pc.classe_id = v_classe.id;
        insert into public.type_evaluation_classe (classe_id, nom, actif)
        select v_classe_id, t.nom, t.actif
          from public.type_evaluation_classe t where t.classe_id = v_classe.id;
        classes_reconduites := classes_reconduites + 1;
    end loop;
    update public.classe c set annee_close = true where c.annee_id = v_ancienne;

    eleves_inscrits := 0;
    eleves_sans_classe := 0;
    for v_choix in
        select i.liaison_id, i.etablissement_id, d.value ->> 'classe_id' as classe_id
          from jsonb_array_elements(p_destinations) d
          join public.inscription_eleve_classe i
            on i.id = (d.value ->> 'inscription_id')::uuid
    loop
        if v_choix.classe_id is null then
            eleves_sans_classe := eleves_sans_classe + 1;
            continue;
        end if;
        insert into public.inscription_eleve_classe (
            liaison_id, classe_id, etablissement_id, statut
        )
        values (
            v_choix.liaison_id, (v_classes ->> v_choix.classe_id)::uuid,
            v_choix.etablissement_id, 'actif'
        )
        on conflict (liaison_id, classe_id) where statut = 'actif' do nothing;
        eleves_inscrits := eleves_inscrits + 1;
    end loop;
    return next;
end;
$$;

revoke all on function public.classe_rattacher_annee() from public, anon, authenticated;
revoke all on function public.classe_copier_periodes() from public, anon, authenticated;
revoke all on function public.refuser_annee_close() from public, anon, authenticated;
do $$
declare
    v_fonction text;
begin
    foreach v_fonction in array array[
        'lister_annees_scolaires(uuid)',
        'ouvrir_annee_scolaire(uuid, text, jsonb)',
        'modifier_periodes_annee(uuid, jsonb)',
        'lister_eleves_passage(uuid)',
        'passer_annee_scolaire(uuid, text, jsonb, jsonb)'
    ] loop
        execute format('revoke all on function public.%s from public, anon', v_fonction);
        execute format('grant execute on function public.%s to authenticated', v_fonction);
    end loop;
end;
$$;
