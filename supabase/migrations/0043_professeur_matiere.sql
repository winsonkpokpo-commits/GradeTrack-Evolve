-- =============================================================================
-- 0043 — Chaque professeur ne modifie que les notes de sa matière (E2)
--
-- * L'administration attribue chaque matière d'une classe à un professeur.
-- * Seul ce professeur crée, corrige, publie ou supprime les évaluations de la
--   matière. Directeur, censeur et surveillant général consultent ; en cas
--   d'erreur, l'établissement prévient le professeur.
-- * Une note officielle ne s'écrit plus directement dans public.note : tout passe
--   par une évaluation. Une ancienne note isolée se supprime par le professeur.
-- * Les matières choisies à l'invitation sont attribuées à l'acceptation ; elles
--   suivent la classe au passage d'année.
--
-- Table sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Attribution : un professeur par matière et par classe -------------------------
create table if not exists public.professeur_matiere (
    classe_id uuid not null,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    professeur_id uuid not null,
    created_at timestamptz not null default now(),
    primary key (classe_id, matiere_id),
    -- Un professeur retiré de la classe perd ses matières.
    constraint professeur_matiere_affectation_fk
        foreign key (professeur_id, classe_id)
        references public.professeur_classe (professeur_id, classe_id) on delete cascade
);
comment on table public.professeur_matiere is
    'Professeur chargé d''une matière dans une classe : seul à modifier ses notes.';
create index if not exists professeur_matiere_professeur_idx
    on public.professeur_matiere (professeur_id, classe_id);
alter table public.professeur_matiere enable row level security;
revoke all on table public.professeur_matiere from public, anon, authenticated;

alter table public.invitation_professeur
    add column if not exists matieres uuid[] not null default '{}';
comment on column public.invitation_professeur.matieres is
    'Matières attribuées au professeur quand il accepte.';

-- 2. Règle d'accès ------------------------------------------------------------------
create or replace function public.peut_noter_matiere(p_classe_id uuid, p_matiere_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
          from public.professeur_matiere pm
          join public.professeur p on p.id = pm.professeur_id
         where pm.classe_id = p_classe_id
           and pm.matiere_id = p_matiere_id
           and p.utilisateur_id = auth.uid()
    );
$$;

create or replace function public.peut_noter_inscription(p_inscription_id uuid, p_matiere_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1 from public.inscription_eleve_classe i
         where i.id = p_inscription_id and public.peut_noter_matiere(i.classe_id, p_matiere_id)
    );
$$;

-- Création : complète enregistrer_evaluation, qui vérifie déjà la classe et l'année.
create or replace function public.verifier_professeur_evaluation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is not null and not public.peut_noter_matiere(new.classe_id, new.matiere_id) then
        raise exception 'Matière non attribuée à ce compte.'
            using errcode = 'PT403', detail = 'matiere_non_attribuee';
    end if;
    return new;
end;
$$;
drop trigger if exists trg_verifier_professeur_evaluation on public.evaluation;
create trigger trg_verifier_professeur_evaluation
    before insert on public.evaluation
    for each row execute function public.verifier_professeur_evaluation();

-- Modification, saisie, publication et suppression passent toutes par ici.
create or replace function public.evaluation_a_modifier(p_evaluation_id uuid)
returns public.evaluation
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.evaluation%rowtype;
begin
    select * into v from public.evaluation e where e.id = p_evaluation_id for update;
    if not found then
        raise exception 'Évaluation introuvable.'
            using errcode = 'PT404', detail = 'evaluation_introuvable';
    end if;
    perform public.exiger_saisie_classe(v.classe_id);
    if not public.peut_noter_matiere(v.classe_id, v.matiere_id) then
        raise exception 'Matière non attribuée à ce compte.'
            using errcode = 'PT403', detail = 'matiere_non_attribuee';
    end if;
    return v;
end;
$$;

-- Écriture directe d'une note officielle : refusée. Security invoker (voir 0042).
create or replace function public.proteger_note_evaluation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user in ('anon', 'authenticated') then
        if (tg_op <> 'INSERT' and old.evaluation_id is not null)
           or (tg_op <> 'DELETE' and new.evaluation_id is not null) then
            raise exception 'Cette note se modifie dans son évaluation.'
                using errcode = 'PT409', detail = 'note_d_evaluation';
        end if;
        if (tg_op <> 'DELETE' and new.inscription_id is not null)
           or (tg_op = 'UPDATE' and old.inscription_id is not null) then
            raise exception 'Une note officielle se saisit dans une évaluation.'
                using errcode = '42501', detail = 'note_par_evaluation';
        end if;
        if tg_op = 'DELETE' and old.inscription_id is not null
           and not public.peut_noter_inscription(old.inscription_id, old.matiere_id) then
            raise exception 'Seul le professeur de la matière supprime cette note.'
                using errcode = '42501', detail = 'matiere_non_attribuee';
        end if;
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

-- 3. Attribuer les matières -----------------------------------------------------------
create or replace function public.exiger_attribution(p_classe_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_classe public.classe%rowtype;
begin
    select * into v_classe from public.classe c where c.id = p_classe_id;
    if auth.uid() is null or not found
       or public.is_establishment_admin(v_classe.etablissement_id) is not true then
        raise exception 'Attribution réservée à l''administration.'
            using errcode = 'PT403', detail = 'attribution_reservee';
    end if;
    if v_classe.annee_close then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
end;
$$;

-- p_attributions : [{"matiere_id", "professeur_id" ou null}]. Tout passe, ou rien.
create or replace function public.attribuer_matieres(p_classe_id uuid, p_attributions jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v record;
begin
    perform public.exiger_attribution(p_classe_id);
    for v in
        select x.matiere_id, x.professeur_id
          from jsonb_to_recordset(p_attributions) as x (matiere_id uuid, professeur_id uuid)
    loop
        if not exists (select 1 from public.maquette_pedagogique m
                        where m.classe_id = p_classe_id and m.matiere_id = v.matiere_id) then
            raise exception 'Matière hors référentiel.'
                using errcode = 'PT422', detail = 'matiere_hors_referentiel';
        end if;
        if v.professeur_id is null then
            delete from public.professeur_matiere pm
             where pm.classe_id = p_classe_id and pm.matiere_id = v.matiere_id;
            continue;
        end if;
        if not exists (select 1 from public.professeur_classe pc
                        where pc.classe_id = p_classe_id and pc.professeur_id = v.professeur_id) then
            raise exception 'Professeur hors de la classe.'
                using errcode = 'PT422', detail = 'professeur_hors_classe';
        end if;
        insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
        values (p_classe_id, v.matiere_id, v.professeur_id)
        on conflict (classe_id, matiere_id) do update set professeur_id = excluded.professeur_id;
    end loop;
end;
$$;

create or replace function public.choisir_matieres_invitation(p_invitation_id uuid, p_matieres uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classe uuid;
begin
    select i.classe_id into v_classe from public.invitation_professeur i
     where i.id = p_invitation_id and i.statut = 'en_attente' for update;
    perform public.exiger_attribution(v_classe);
    if exists (
        select unnest(p_matieres)
        except
        select m.matiere_id from public.maquette_pedagogique m where m.classe_id = v_classe
    ) then
        raise exception 'Matière hors référentiel.'
            using errcode = 'PT422', detail = 'matiere_hors_referentiel';
    end if;
    update public.invitation_professeur i set matieres = coalesce(p_matieres, '{}')
     where i.id = p_invitation_id;
end;
$$;

-- À l'acceptation, sans reprendre une matière attribuée entre-temps à un autre.
create or replace function public.attribuer_matieres_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
    select distinct new.classe_id, m.matiere_id, pc.professeur_id
      from public.maquette_pedagogique m
      join public.professeur p
        on p.utilisateur_id = new.acceptee_par_utilisateur_id
       and p.etablissement_id = new.etablissement_id
      join public.professeur_classe pc on pc.professeur_id = p.id and pc.classe_id = new.classe_id
     where m.classe_id = new.classe_id and m.matiere_id = any (new.matieres)
    on conflict (classe_id, matiere_id) do nothing;
    return null;
end;
$$;
drop trigger if exists trg_attribuer_matieres_invitation on public.invitation_professeur;
create trigger trg_attribuer_matieres_invitation
    after update of statut on public.invitation_professeur
    for each row when (new.statut = 'acceptee' and old.statut <> 'acceptee')
    execute function public.attribuer_matieres_invitation();

-- 4. Lecture (STABLE : accessible au surveillant général) -------------------------------
create or replace function public.lister_professeurs_matieres(p_classe_id uuid)
returns table (
    matiere_id uuid, matiere_nom text, professeur_id uuid, professeur_nom text, a_moi boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
    if auth.uid() is null or p_classe_id is null or not public.can_manage_class(p_classe_id) then
        raise exception 'Classe non gérée par ce compte.'
            using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return query
    select m.id, m.nom::text, pm.professeur_id,
           case when p.id is not null then
               coalesce(nullif(btrim(concat_ws(' ', u.prenom, u.nom)), ''), u.email::text)
           end,
           coalesce(p.utilisateur_id = auth.uid(), false)
      from public.matiere m
      left join public.professeur_matiere pm on pm.classe_id = p_classe_id and pm.matiere_id = m.id
      left join public.professeur p on p.id = pm.professeur_id
      left join public.utilisateur u on u.id = p.utilisateur_id
     where m.id in (select q.matiere_id from public.maquette_pedagogique q where q.classe_id = p_classe_id)
     order by m.nom, m.id;
end;
$$;

-- 5. Passage d'année : version de 0038, plus la reprise des matières attribuées -----------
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
        insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
        select v_classe_id, pm.matiere_id, pm.professeur_id
          from public.professeur_matiere pm where pm.classe_id = v_classe.id;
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

-- 6. Droits --------------------------------------------------------------------------------
revoke all on function public.peut_noter_matiere(uuid, uuid) from public, anon, authenticated;
revoke all on function public.peut_noter_inscription(uuid, uuid) from public, anon;
revoke all on function public.verifier_professeur_evaluation() from public, anon, authenticated;
revoke all on function public.evaluation_a_modifier(uuid) from public, anon, authenticated;
revoke all on function public.proteger_note_evaluation() from public, anon, authenticated;
revoke all on function public.exiger_attribution(uuid) from public, anon, authenticated;
revoke all on function public.attribuer_matieres_invitation() from public, anon, authenticated;
revoke all on function public.attribuer_matieres(uuid, jsonb) from public, anon;
revoke all on function public.choisir_matieres_invitation(uuid, uuid[]) from public, anon;
revoke all on function public.lister_professeurs_matieres(uuid) from public, anon;
revoke all on function public.passer_annee_scolaire(uuid, text, jsonb, jsonb) from public, anon;
-- Appelée par le déclencheur de public.note, avec les droits de l'utilisateur.
grant execute on function public.peut_noter_inscription(uuid, uuid) to authenticated;
grant execute on function public.attribuer_matieres(uuid, jsonb) to authenticated;
grant execute on function public.choisir_matieres_invitation(uuid, uuid[]) to authenticated;
grant execute on function public.lister_professeurs_matieres(uuid) to authenticated;
grant execute on function public.passer_annee_scolaire(uuid, text, jsonb, jsonb) to authenticated;

commit;
