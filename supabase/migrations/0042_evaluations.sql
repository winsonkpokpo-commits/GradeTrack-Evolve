-- =============================================================================
-- 0042 — Évaluations et saisie rapide des notes (E2, première tranche)
--
-- Une évaluation (interrogation, devoir, composition) porte les notes de toute la
-- classe. Brouillon : les saisies restent dans evaluation_note, invisibles de
-- l'élève et du parent. Publication : elles sont reportées sur 20 dans public.note,
-- que lisent déjà le tableau de bord, la maîtrise, le suivi parent et les moyennes.
--
-- Absent : 0 par défaut, signalé en commentaire. Dispensé : aucune note.
-- Après la première publication, chaque changement est écrit dans journal_note.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Tables ---------------------------------------------------------------------
create table if not exists public.evaluation (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id),
    trimestre_id uuid not null references public.trimestre (id),
    type text not null check (type in ('interrogation', 'devoir', 'composition')),
    titre text not null check (char_length(btrim(titre)) between 1 and 80),
    date_evaluation date not null,
    bareme numeric(5, 2) not null default 20 check (bareme between 1 and 100),
    publiee_le timestamptz,
    premiere_publication_le timestamptz,
    cree_par uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now()
);
comment on table public.evaluation is
    'Évaluation d''une classe. publiee_le null : brouillon, invisible de l''élève.';
create index if not exists evaluation_classe_idx on public.evaluation (classe_id, date_evaluation desc);
create unique index if not exists evaluation_composition_unique
    on public.evaluation (classe_id, matiere_id, trimestre_id) where type = 'composition';

create table if not exists public.evaluation_note (
    evaluation_id uuid not null references public.evaluation (id) on delete cascade,
    inscription_id uuid not null references public.inscription_eleve_classe (id) on delete cascade,
    statut text not null check (statut in ('note', 'absent', 'dispense')),
    valeur numeric(5, 2) check (valeur >= 0),
    primary key (evaluation_id, inscription_id),
    constraint evaluation_note_valeur check ((statut = 'note') = (valeur is not null))
);
comment on column public.evaluation_note.valeur is 'Note sur le barème de l''évaluation.';
create index if not exists evaluation_note_inscription_idx on public.evaluation_note (inscription_id);

-- evaluation_id sans clé étrangère : la trace survit à la suppression de l'évaluation.
create table if not exists public.journal_note (
    id bigint generated always as identity primary key,
    classe_id uuid not null references public.classe (id) on delete cascade,
    evaluation_id uuid not null,
    evaluation_libelle text not null,
    inscription_id uuid references public.inscription_eleve_classe (id) on delete cascade,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    action text not null check (action in ('publication', 'retrait', 'modification', 'note', 'suppression')),
    avant text,
    apres text,
    created_at timestamptz not null default now()
);
create index if not exists journal_note_classe_idx on public.journal_note (classe_id, id desc);
create index if not exists journal_note_inscription_idx on public.journal_note (inscription_id);

alter table public.evaluation enable row level security;
alter table public.evaluation_note enable row level security;
alter table public.journal_note enable row level security;
revoke all on table public.evaluation, public.evaluation_note, public.journal_note
    from public, anon, authenticated;

alter table public.note add column if not exists evaluation_id uuid
    references public.evaluation (id) on delete cascade;
comment on column public.note.evaluation_id is
    'Évaluation source ; NULL pour une note personnelle ou saisie avant les évaluations.';
create unique index if not exists note_evaluation_unique
    on public.note (evaluation_id, inscription_id);

-- 2. Une note issue d'une évaluation ne se modifie que par les fonctions, donc avec trace.
-- Security invoker : current_user vaut « authenticated » pour un accès direct,
-- le propriétaire de la fonction sinon.
create or replace function public.proteger_note_evaluation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user in ('anon', 'authenticated')
       and ((tg_op <> 'INSERT' and old.evaluation_id is not null)
         or (tg_op <> 'DELETE' and new.evaluation_id is not null)) then
        raise exception 'Cette note se modifie dans son évaluation.'
            using errcode = 'PT409', detail = 'note_d_evaluation';
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;
drop trigger if exists trg_proteger_note_evaluation on public.note;
create trigger trg_proteger_note_evaluation
    before insert or update or delete on public.note
    for each row execute function public.proteger_note_evaluation();

-- 3. Fonctions internes -----------------------------------------------------------
-- Mêmes élèves que lister_eleves_classe_scolaire ; actif = false pour une année close.
create or replace function public.eleves_de_classe(p_classe_id uuid)
returns table (inscription_id uuid, eleve_id uuid, nom text, prenom text, actif boolean)
language sql
stable
security definer
set search_path = ''
as $$
    select i.id, l.eleve_id, u.nom::text, u.prenom::text, i.statut = 'actif'
      from public.inscription_eleve_classe i
      join public.liaison_eleve_etablissement l
        on l.id = i.liaison_id and l.etablissement_id = i.etablissement_id
      join public.eleve e on e.id = l.eleve_id
      join public.utilisateur u on u.id = e.utilisateur_id
     where i.classe_id = p_classe_id
       and i.statut in ('actif', 'ancien')
       and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date);
$$;

create or replace function public.exiger_saisie_classe(p_classe_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or p_classe_id is null or not public.can_manage_class(p_classe_id) then
        raise exception 'Classe non gérée par ce compte.'
            using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    if exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close) then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
end;
$$;

-- Verrouille l'évaluation : deux enregistrements simultanés passent l'un après l'autre.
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
    return v;
end;
$$;

create or replace function public.libelle_evaluation(p public.evaluation)
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select concat_ws(' · ', m.nom, p.titre, t.nom, to_char(p.date_evaluation, 'DD/MM/YYYY'),
                     'sur ' || trim_scale(p.bareme))
      from public.matiere m, public.trimestre t
     where m.id = p.matiere_id and t.id = p.trimestre_id;
$$;

create or replace function public.libelle_saisie(p_statut text, p_valeur numeric, p_bareme numeric)
returns text
language sql
immutable
set search_path = ''
as $$
    select case p_statut
        when 'note' then replace(trim_scale(p_valeur)::text, '.', ',') || '/' || trim_scale(p_bareme)
        when 'absent' then 'Absent'
        when 'dispense' then 'Dispensé'
    end;
$$;

-- Aligne public.note sur les saisies d'une évaluation publiée.
create or replace function public.reporter_evaluation(p public.evaluation)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    delete from public.note n
     where n.evaluation_id = p.id
       and exists (select 1 from public.evaluation_note en
                    where en.evaluation_id = p.id and en.inscription_id = n.inscription_id
                      and en.statut = 'dispense');

    insert into public.note as n (
        eleve_id, inscription_id, evaluation_id, matiere_id, trimestre_id, valeur, coefficient,
        date_evaluation, type_evaluation, commentaire, saisie_par_utilisateur_id
    )
    select e.eleve_id, e.inscription_id, p.id, p.matiere_id, p.trimestre_id,
           case when en.statut = 'absent' then 0 else round(en.valeur * 20 / p.bareme, 2) end,
           1, p.date_evaluation, p.type,
           p.titre || case when en.statut = 'absent' then ' — absent, 0 par défaut' else '' end,
           auth.uid()
      from public.evaluation_note en
      join public.eleves_de_classe(p.classe_id) e on e.inscription_id = en.inscription_id and e.actif
     where en.evaluation_id = p.id and en.statut in ('note', 'absent')
    on conflict (evaluation_id, inscription_id) do update
       set trimestre_id = excluded.trimestre_id,
           valeur = excluded.valeur,
           date_evaluation = excluded.date_evaluation,
           type_evaluation = excluded.type_evaluation,
           commentaire = excluded.commentaire,
           saisie_par_utilisateur_id = excluded.saisie_par_utilisateur_id
     where (n.trimestre_id, n.valeur, n.date_evaluation, n.type_evaluation, n.commentaire)
        is distinct from
           (excluded.trimestre_id, excluded.valeur, excluded.date_evaluation,
            excluded.type_evaluation, excluded.commentaire);
end;
$$;

-- 4. Créer ou modifier une évaluation ---------------------------------------------
-- La matière d'une évaluation existante ne change pas. Titre vide : numéroté.
create or replace function public.enregistrer_evaluation(
    p_classe_id uuid,
    p_evaluation_id uuid,
    p_matiere_id uuid,
    p_trimestre_id uuid,
    p_type text,
    p_titre text,
    p_date date,
    p_bareme numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.evaluation%rowtype;
    v_avant text;
    v_matiere uuid := p_matiere_id;
    v_titre text := nullif(btrim(p_titre), '');
begin
    if p_evaluation_id is null then
        perform public.exiger_saisie_classe(p_classe_id);
    else
        v := public.evaluation_a_modifier(p_evaluation_id);
        if v.classe_id is distinct from p_classe_id then
            raise exception 'Évaluation introuvable.'
                using errcode = 'PT404', detail = 'evaluation_introuvable';
        end if;
        v_matiere := v.matiere_id;
        v_avant := public.libelle_evaluation(v);
    end if;

    if coalesce(p_type, '') not in ('interrogation', 'devoir', 'composition')
       or p_date is null or p_bareme is null or p_bareme not between 1 and 100
       or char_length(v_titre) > 80 then
        raise exception 'Évaluation invalide.'
            using errcode = 'PT422', detail = 'evaluation_invalide';
    end if;
    if p_evaluation_id is null and not exists (
        select 1 from public.maquette_pedagogique m
         where m.classe_id = p_classe_id and m.matiere_id = v_matiere
    ) then
        raise exception 'Matière hors référentiel.'
            using errcode = 'PT422', detail = 'matiere_hors_referentiel';
    end if;
    if not exists (
        select 1 from public.trimestre t where t.id = p_trimestre_id and t.classe_id = p_classe_id
    ) then
        raise exception 'Période hors classe.'
            using errcode = 'PT422', detail = 'periode_invalide';
    end if;
    if exists (select 1 from public.evaluation_note en
                where en.evaluation_id = p_evaluation_id and en.valeur > p_bareme) then
        raise exception 'Barème inférieur à une note saisie.'
            using errcode = 'PT409', detail = 'bareme_trop_petit';
    end if;

    if v_titre is null then
        v_titre := case p_type
            when 'composition' then 'Composition'
            else (case p_type when 'interrogation' then 'Interrogation ' else 'Devoir ' end) || (
                select count(*) + 1 from public.evaluation e
                 where e.classe_id = p_classe_id and e.matiere_id = v_matiere
                   and e.trimestre_id = p_trimestre_id and e.type = p_type
                   and e.id is distinct from p_evaluation_id)
        end;
    end if;

    begin
        if p_evaluation_id is null then
            insert into public.evaluation (
                classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, bareme, cree_par
            ) values (
                p_classe_id, v_matiere, p_trimestre_id, p_type, v_titre, p_date, p_bareme, auth.uid()
            ) returning * into v;
            return v.id;
        end if;
        update public.evaluation e
           set trimestre_id = p_trimestre_id, type = p_type, titre = v_titre,
               date_evaluation = p_date, bareme = p_bareme
         where e.id = p_evaluation_id
        returning * into v;
    exception when unique_violation then
        raise exception 'Composition déjà créée.'
            using errcode = 'PT409', detail = 'composition_existante';
    end;

    if v.premiere_publication_le is not null and v_avant is distinct from public.libelle_evaluation(v) then
        insert into public.journal_note (
            classe_id, evaluation_id, evaluation_libelle, auteur_id, action, avant, apres
        ) values (
            v.classe_id, v.id, public.libelle_evaluation(v), auth.uid(),
            'modification', v_avant, public.libelle_evaluation(v)
        );
    end if;
    if v.publiee_le is not null then
        perform public.reporter_evaluation(v);
    end if;
    return v.id;
end;
$$;

-- 5. Saisir des notes -------------------------------------------------------------
-- p_notes : [{"inscription_id", "statut": note|absent|dispense|null, "valeur"}].
-- statut null efface la saisie (brouillon seulement). Tout passe, ou rien.
create or replace function public.enregistrer_notes_evaluation(p_evaluation_id uuid, p_notes jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.evaluation%rowtype := public.evaluation_a_modifier(p_evaluation_id);
    v_ligne record;
    v_ancien record;
    v_change integer := 0;
begin
    if jsonb_typeof(p_notes) is distinct from 'array' or jsonb_array_length(p_notes) > 300 then
        raise exception 'Saisie invalide.' using errcode = 'PT422', detail = 'note_invalide';
    end if;

    for v_ligne in
        select x.inscription_id, x.statut, round(x.valeur, 2) as valeur
          from jsonb_to_recordset(p_notes) as x (inscription_id uuid, statut text, valeur numeric)
    loop
        if not exists (select 1 from public.eleves_de_classe(v.classe_id) e
                        where e.inscription_id = v_ligne.inscription_id and e.actif) then
            raise exception 'Élève hors de la classe.'
                using errcode = 'PT409', detail = 'eleve_hors_classe';
        end if;
        if coalesce(v_ligne.statut, 'absent') not in ('note', 'absent', 'dispense')
           or (coalesce(v_ligne.statut, '') = 'note') <> (v_ligne.valeur is not null)
           or v_ligne.valeur not between 0 and v.bareme then
            raise exception 'Note invalide.' using errcode = 'PT422', detail = 'note_invalide';
        end if;
        if v_ligne.statut is null and v.publiee_le is not null then
            raise exception 'Note publiée sans remplacement.'
                using errcode = 'PT409', detail = 'note_publiee_vide';
        end if;

        select en.statut, en.valeur into v_ancien
          from public.evaluation_note en
         where en.evaluation_id = v.id and en.inscription_id = v_ligne.inscription_id;
        continue when (v_ancien.statut, v_ancien.valeur)
                      is not distinct from (v_ligne.statut, v_ligne.valeur);

        if v_ligne.statut is null then
            delete from public.evaluation_note en
             where en.evaluation_id = v.id and en.inscription_id = v_ligne.inscription_id;
        else
            insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
            values (v.id, v_ligne.inscription_id, v_ligne.statut, v_ligne.valeur)
            on conflict (evaluation_id, inscription_id) do update
               set statut = excluded.statut, valeur = excluded.valeur;
        end if;
        v_change := v_change + 1;

        if v.premiere_publication_le is not null then
            insert into public.journal_note (
                classe_id, evaluation_id, evaluation_libelle, inscription_id, auteur_id, action, avant, apres
            ) values (
                v.classe_id, v.id, public.libelle_evaluation(v), v_ligne.inscription_id, auth.uid(), 'note',
                public.libelle_saisie(v_ancien.statut, v_ancien.valeur, v.bareme),
                public.libelle_saisie(v_ligne.statut, v_ligne.valeur, v.bareme)
            );
        end if;
    end loop;

    if v.publiee_le is not null and v_change > 0 then
        perform public.reporter_evaluation(v);
    end if;
    return v_change;
end;
$$;

-- 6. Publier, ou retirer aux élèves -------------------------------------------------
-- p_absents : les élèves sans saisie sont marqués absents.
create or replace function public.publier_evaluation(
    p_evaluation_id uuid,
    p_publier boolean,
    p_absents boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.evaluation%rowtype := public.evaluation_a_modifier(p_evaluation_id);
begin
    if p_publier is null or p_publier = (v.publiee_le is not null) then
        return;
    end if;

    if p_publier then
        if p_absents then
            insert into public.evaluation_note (evaluation_id, inscription_id, statut)
            select v.id, e.inscription_id, 'absent'
              from public.eleves_de_classe(v.classe_id) e where e.actif
            on conflict (evaluation_id, inscription_id) do nothing;
        end if;
        if not exists (select 1 from public.eleves_de_classe(v.classe_id) e where e.actif)
           or exists (
            select 1 from public.eleves_de_classe(v.classe_id) e
             where e.actif and not exists (
                 select 1 from public.evaluation_note en
                  where en.evaluation_id = v.id and en.inscription_id = e.inscription_id)
        ) then
            raise exception 'Saisie incomplète.'
                using errcode = 'PT409', detail = 'saisie_incomplete';
        end if;
        update public.evaluation e
           set publiee_le = now(), premiere_publication_le = coalesce(e.premiere_publication_le, now())
         where e.id = v.id
        returning * into v;
        perform public.reporter_evaluation(v);
    else
        update public.evaluation e set publiee_le = null where e.id = v.id returning * into v;
        delete from public.note n where n.evaluation_id = v.id;
    end if;

    insert into public.journal_note (classe_id, evaluation_id, evaluation_libelle, auteur_id, action)
    values (v.classe_id, v.id, public.libelle_evaluation(v), auth.uid(),
            case when p_publier then 'publication' else 'retrait' end);
end;
$$;

create or replace function public.supprimer_evaluation(p_evaluation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.evaluation%rowtype := public.evaluation_a_modifier(p_evaluation_id);
begin
    if v.premiere_publication_le is not null then
        insert into public.journal_note (
            classe_id, evaluation_id, evaluation_libelle, inscription_id, auteur_id, action, avant
        )
        select v.classe_id, v.id, public.libelle_evaluation(v), en.inscription_id, auth.uid(),
               'suppression', public.libelle_saisie(en.statut, en.valeur, v.bareme)
          from public.evaluation_note en
         where en.evaluation_id = v.id;
    end if;
    delete from public.evaluation e where e.id = v.id;
end;
$$;

-- 7. Lectures (STABLE : accessibles au surveillant général) ---------------------------
create or replace function public.lister_evaluations(p_classe_id uuid)
returns table (
    id uuid, matiere_id uuid, matiere_nom text, trimestre_id uuid, trimestre_nom text,
    type text, titre text, date_evaluation date, bareme numeric, publiee_le timestamptz,
    effectif integer, saisies integer, absents integer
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
    with eleves as materialized (
        select e.inscription_id from public.eleves_de_classe(p_classe_id) e
    )
    select v.id, v.matiere_id, m.nom::text, v.trimestre_id, t.nom::text, v.type, v.titre,
           v.date_evaluation, v.bareme, v.publiee_le,
           (select count(*)::integer from eleves),
           (select count(*)::integer from public.evaluation_note en join eleves using (inscription_id)
             where en.evaluation_id = v.id),
           (select count(*)::integer from public.evaluation_note en join eleves using (inscription_id)
             where en.evaluation_id = v.id and en.statut = 'absent')
      from public.evaluation v
      join public.matiere m on m.id = v.matiere_id
      join public.trimestre t on t.id = v.trimestre_id
     where v.classe_id = p_classe_id
     order by v.date_evaluation desc, v.created_at desc;
end;
$$;

create or replace function public.lister_notes_evaluation(p_evaluation_id uuid)
returns table (inscription_id uuid, nom text, prenom text, statut text, valeur numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
    v_classe uuid := (select e.classe_id from public.evaluation e where e.id = p_evaluation_id);
begin
    if auth.uid() is null or v_classe is null or not public.can_manage_class(v_classe) then
        raise exception 'Évaluation introuvable.'
            using errcode = 'PT404', detail = 'evaluation_introuvable';
    end if;
    return query
    select e.inscription_id, e.nom, e.prenom, en.statut, en.valeur
      from public.eleves_de_classe(v_classe) e
      left join public.evaluation_note en
        on en.evaluation_id = p_evaluation_id and en.inscription_id = e.inscription_id
     order by e.nom, e.prenom, e.inscription_id;
end;
$$;

create or replace function public.lister_journal_notes(p_classe_id uuid)
returns table (
    id bigint, cree_le timestamptz, auteur text, action text,
    evaluation text, eleve text, avant text, apres text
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
    select j.id, j.created_at, nullif(btrim(concat_ws(' ', a.prenom, a.nom)), ''), j.action,
           j.evaluation_libelle, nullif(btrim(concat_ws(' ', u.prenom, u.nom)), ''), j.avant, j.apres
      from public.journal_note j
      left join public.utilisateur a on a.id = j.auteur_id
      left join public.inscription_eleve_classe i on i.id = j.inscription_id
      left join public.liaison_eleve_etablissement l on l.id = i.liaison_id
      left join public.eleve e on e.id = l.eleve_id
      left join public.utilisateur u on u.id = e.utilisateur_id
     where j.classe_id = p_classe_id
     order by j.id desc
     limit 200;
end;
$$;

-- 8. Droits ---------------------------------------------------------------------------
revoke all on function public.proteger_note_evaluation() from public, anon, authenticated;
revoke all on function public.eleves_de_classe(uuid) from public, anon, authenticated;
revoke all on function public.exiger_saisie_classe(uuid) from public, anon, authenticated;
revoke all on function public.evaluation_a_modifier(uuid) from public, anon, authenticated;
revoke all on function public.libelle_evaluation(public.evaluation) from public, anon, authenticated;
revoke all on function public.libelle_saisie(text, numeric, numeric) from public, anon, authenticated;
revoke all on function public.reporter_evaluation(public.evaluation) from public, anon, authenticated;

revoke all on function public.enregistrer_evaluation(uuid, uuid, uuid, uuid, text, text, date, numeric) from public, anon;
revoke all on function public.enregistrer_notes_evaluation(uuid, jsonb) from public, anon;
revoke all on function public.publier_evaluation(uuid, boolean, boolean) from public, anon;
revoke all on function public.supprimer_evaluation(uuid) from public, anon;
revoke all on function public.lister_evaluations(uuid) from public, anon;
revoke all on function public.lister_notes_evaluation(uuid) from public, anon;
revoke all on function public.lister_journal_notes(uuid) from public, anon;
grant execute on function public.enregistrer_evaluation(uuid, uuid, uuid, uuid, text, text, date, numeric) to authenticated;
grant execute on function public.enregistrer_notes_evaluation(uuid, jsonb) to authenticated;
grant execute on function public.publier_evaluation(uuid, boolean, boolean) to authenticated;
grant execute on function public.supprimer_evaluation(uuid) to authenticated;
grant execute on function public.lister_evaluations(uuid) to authenticated;
grant execute on function public.lister_notes_evaluation(uuid) to authenticated;
grant execute on function public.lister_journal_notes(uuid) to authenticated;

commit;
