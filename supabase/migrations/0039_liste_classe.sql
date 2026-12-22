-- =============================================================================
-- 0039 — Liste d'élèves d'une classe (E1)
--
-- L'administration ou le professeur principal colle la liste de la classe. Aucun
-- compte n'est créé : une ligne attend l'élève, qui rejoint la classe comme avant
-- (code ou invitation) et se rattache à sa ligne quand le nom correspond sans
-- ambiguïté (accents, casse et ordre nom/prénom ignorés).
--
-- * Une ligne ne donne aucun accès et ne contient que nom, prénom, naissance.
-- * La date de naissance n'est visible que de l'admin et du professeur principal.
-- * Au passage d'année, la ligne d'un élève le suit dans sa nouvelle classe.
--
-- Accès par fonctions uniquement. Rejouable.
-- =============================================================================

create table if not exists public.liste_eleve (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    nom text not null check (char_length(btrim(nom)) between 1 and 80),
    prenom text not null check (char_length(btrim(prenom)) between 1 and 80),
    date_naissance date check (date_naissance >= '1950-01-01'),
    inscription_id uuid references public.inscription_eleve_classe (id) on delete set null,
    created_at timestamptz not null default now()
);
comment on table public.liste_eleve is
    'Ligne de la liste de classe saisie par l''établissement ; inscription_id une fois l''élève entré.';
create index if not exists liste_eleve_classe_idx on public.liste_eleve (classe_id);
create unique index if not exists liste_eleve_inscription_unique
    on public.liste_eleve (inscription_id) where inscription_id is not null;

alter table public.liste_eleve enable row level security;
revoke all on table public.liste_eleve from public, anon, authenticated;

-- « Awa DOSSOU-Yovo » et « dossou yovo, Awa » donnent la même clé.
create or replace function public.cle_nom_eleve(p_nom text, p_prenom text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(string_agg(mot, ' ' order by mot), '')
      from regexp_split_to_table(
          lower(extensions.unaccent(coalesce(p_nom, '') || ' ' || coalesce(p_prenom, ''))),
          '[^a-z0-9]+'
      ) as mot
     where mot <> '';
$$;
revoke all on function public.cle_nom_eleve(text, text) from public, anon, authenticated;

-- Rattache une inscription active à sa ligne, seulement sans homonyme possible.
create or replace function public.rattacher_liste_auto(p_inscription_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid;
    v_liaison uuid;
    v_cle text;
    v_lignes uuid[];
begin
    select i.classe_id, i.liaison_id, public.cle_nom_eleve(u.nom, u.prenom)
      into v_classe, v_liaison, v_cle
      from public.inscription_eleve_classe i
      join public.liaison_eleve_etablissement l on l.id = i.liaison_id
      join public.eleve e on e.id = l.eleve_id
      join public.utilisateur u on u.id = e.utilisateur_id
     where i.id = p_inscription_id and i.statut = 'actif';
    if not found or v_cle = ''
       or exists (select 1 from public.liste_eleve s where s.inscription_id = p_inscription_id) then
        return false;
    end if;

    -- Lignes libres, ou laissées par une inscription terminée du même élève.
    select array_agg(s.id) into v_lignes
      from public.liste_eleve s
      left join public.inscription_eleve_classe i on i.id = s.inscription_id
     where s.classe_id = v_classe
       and public.cle_nom_eleve(s.nom, s.prenom) = v_cle
       and (s.inscription_id is null or (i.statut <> 'actif' and i.liaison_id = v_liaison));
    if coalesce(cardinality(v_lignes), 0) <> 1 then
        return false;
    end if;
    -- Un autre élève inscrit porte le même nom : l'établissement tranche.
    if exists (
        select 1
          from public.inscription_eleve_classe i
          join public.liaison_eleve_etablissement l on l.id = i.liaison_id
          join public.eleve e on e.id = l.eleve_id
          join public.utilisateur u on u.id = e.utilisateur_id
         where i.classe_id = v_classe and i.statut = 'actif' and i.id <> p_inscription_id
           and public.cle_nom_eleve(u.nom, u.prenom) = v_cle
           and not exists (select 1 from public.liste_eleve s where s.inscription_id = i.id)
    ) then
        return false;
    end if;
    update public.liste_eleve s set inscription_id = p_inscription_id where s.id = v_lignes[1];
    return true;
end;
$$;
revoke all on function public.rattacher_liste_auto(uuid) from public, anon, authenticated;

create or replace function public.inscription_suivre_liste()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.statut <> 'actif' or public.rattacher_liste_auto(new.id) then
        return null;
    end if;
    -- Passage d'année : la ligne de la classe close suit l'élève.
    insert into public.liste_eleve (classe_id, nom, prenom, date_naissance, inscription_id)
    select new.classe_id, s.nom, s.prenom, s.date_naissance, new.id
      from public.liste_eleve s
      join public.inscription_eleve_classe i on i.id = s.inscription_id
      join public.classe c on c.id = s.classe_id and c.annee_close
     where i.liaison_id = new.liaison_id
       and not exists (select 1 from public.liste_eleve d where d.inscription_id = new.id)
     order by c.annee_scolaire desc
     limit 1;
    return null;
end;
$$;
revoke all on function public.inscription_suivre_liste() from public, anon, authenticated;
drop trigger if exists trg_inscription_suivre_liste on public.inscription_eleve_classe;
create trigger trg_inscription_suivre_liste
    after insert on public.inscription_eleve_classe
    for each row execute function public.inscription_suivre_liste();

create or replace function public.exiger_gestion_liste(p_classe_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or public.peut_valider_entree_classe(p_classe_id) is not true then
        raise exception 'Liste réservée à l''admin et au professeur principal.'
            using errcode = 'PT403', detail = 'liste_reservee';
    end if;
    if exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close) then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
end;
$$;
revoke all on function public.exiger_gestion_liste(uuid) from public, anon, authenticated;

-- statut : a_rejoindre, inscrit, ou parti (a quitté l'établissement).
create or replace function public.lister_liste_classe(p_classe_id uuid)
returns table (
    id uuid, nom text, prenom text, date_naissance date, inscription_id uuid, statut text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_gestion boolean := public.peut_valider_entree_classe(p_classe_id) is true;
begin
    if auth.uid() is null or public.can_manage_class(p_classe_id) is not true then
        raise exception 'Classe non gérée.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return query
    select s.id, s.nom, s.prenom,
           case when v_gestion then s.date_naissance end,
           s.inscription_id,
           case
               when s.inscription_id is null then 'a_rejoindre'
               when i.statut in ('actif', 'ancien') and l.statut = 'actif' then 'inscrit'
               else 'parti'
           end
      from public.liste_eleve s
      left join public.inscription_eleve_classe i on i.id = s.inscription_id
      left join public.liaison_eleve_etablissement l on l.id = i.liaison_id
     where s.classe_id = p_classe_id
     order by lower(s.nom), lower(s.prenom), s.id;
end;
$$;

-- p_eleves : [{"nom", "prenom", "date_naissance" | null}], 200 lignes au plus.
create or replace function public.importer_liste_classe(p_classe_id uuid, p_eleves jsonb)
returns table (ajoutes integer, doublons integer, rattaches integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_ligne record;
    v_inscription uuid;
begin
    perform public.exiger_gestion_liste(p_classe_id);
    perform 1 from public.classe c where c.id = p_classe_id for update;
    if jsonb_typeof(p_eleves) is distinct from 'array'
       or jsonb_array_length(p_eleves) not between 1 and 200 then
        raise exception 'Liste invalide.' using errcode = 'PT422', detail = 'liste_invalide';
    end if;
    ajoutes := 0;
    doublons := 0;
    rattaches := 0;
    for v_ligne in
        select btrim(x.nom) as nom, btrim(x.prenom) as prenom, x.date_naissance
          from jsonb_to_recordset(p_eleves) as x(nom text, prenom text, date_naissance date)
    loop
        if char_length(coalesce(v_ligne.nom, '')) not between 1 and 80
           or char_length(coalesce(v_ligne.prenom, '')) not between 1 and 80
           or v_ligne.date_naissance not between '1950-01-01' and current_date then
            raise exception 'Ligne invalide.' using errcode = 'PT422', detail = 'liste_invalide';
        end if;
        -- Même nom : doublon, sauf deux dates de naissance différentes (homonymes).
        if exists (
            select 1 from public.liste_eleve s
             where s.classe_id = p_classe_id
               and public.cle_nom_eleve(s.nom, s.prenom)
                   = public.cle_nom_eleve(v_ligne.nom, v_ligne.prenom)
               and (s.date_naissance is null or v_ligne.date_naissance is null
                    or s.date_naissance = v_ligne.date_naissance)
        ) then
            doublons := doublons + 1;
        else
            insert into public.liste_eleve (classe_id, nom, prenom, date_naissance)
            values (p_classe_id, v_ligne.nom, v_ligne.prenom, v_ligne.date_naissance);
            ajoutes := ajoutes + 1;
        end if;
    end loop;
    for v_inscription in
        select i.id from public.inscription_eleve_classe i
         where i.classe_id = p_classe_id and i.statut = 'actif'
    loop
        if public.rattacher_liste_auto(v_inscription) then
            rattaches := rattaches + 1;
        end if;
    end loop;
    return next;
end;
$$;

-- p_inscription_id null : détache la ligne.
create or replace function public.rattacher_ligne_liste(p_ligne_id uuid, p_inscription_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid;
begin
    select s.classe_id into v_classe from public.liste_eleve s where s.id = p_ligne_id for update;
    perform public.exiger_gestion_liste(v_classe);
    if p_inscription_id is not null then
        if not exists (
            select 1 from public.inscription_eleve_classe i
             where i.id = p_inscription_id and i.classe_id = v_classe and i.statut = 'actif'
        ) then
            raise exception 'Élève hors de la classe.'
                using errcode = 'PT422', detail = 'eleve_hors_classe';
        end if;
        if exists (
            select 1 from public.liste_eleve s
             where s.inscription_id = p_inscription_id and s.id <> p_ligne_id
        ) then
            raise exception 'Élève déjà rattaché.'
                using errcode = 'PT409', detail = 'eleve_deja_rattache';
        end if;
    end if;
    update public.liste_eleve s set inscription_id = p_inscription_id where s.id = p_ligne_id;
end;
$$;

create or replace function public.supprimer_ligne_liste(p_ligne_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid;
begin
    select s.classe_id into v_classe from public.liste_eleve s where s.id = p_ligne_id;
    perform public.exiger_gestion_liste(v_classe);
    delete from public.liste_eleve s where s.id = p_ligne_id;
end;
$$;

-- Demandes d'entrée dont l'élève figure sur la liste ; aucune ligne si la classe
-- n'a pas de liste. Fonction à part : lister_demandes_classe (0037) reste rejouable.
create or replace function public.lister_demandes_liste(p_classe_id uuid)
returns table (demande_id uuid, sur_liste boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if public.peut_valider_entree_classe(p_classe_id) is not true then
        raise exception 'Demandes réservées à l''admin et au professeur principal.'
            using errcode = 'PT403', detail = 'validation_reservee';
    end if;
    return query
        select d.id,
               exists (
                   select 1 from public.liste_eleve s
                    where s.classe_id = p_classe_id
                      and public.cle_nom_eleve(s.nom, s.prenom) = public.cle_nom_eleve(u.nom, u.prenom)
               )
          from public.demande_classe d
          join public.eleve e on e.id = d.eleve_id
          join public.utilisateur u on u.id = e.utilisateur_id
         where d.classe_id = p_classe_id
           and d.statut = 'en_attente'
           and exists (select 1 from public.liste_eleve s where s.classe_id = p_classe_id);
end;
$$;

do $$
declare
    v_fonction text;
begin
    foreach v_fonction in array array[
        'lister_liste_classe(uuid)',
        'importer_liste_classe(uuid, jsonb)',
        'rattacher_ligne_liste(uuid, uuid)',
        'supprimer_ligne_liste(uuid)',
        'lister_demandes_liste(uuid)'
    ] loop
        execute format('revoke all on function public.%s from public, anon', v_fonction);
        execute format('grant execute on function public.%s to authenticated', v_fonction);
    end loop;
end;
$$;
