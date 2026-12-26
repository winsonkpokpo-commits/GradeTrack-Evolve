-- =============================================================================
-- 0063 — Le même exercice en trois niveaux (étape 5 de la feuille de route IA)
--
-- Le professeur de la matière prépare un exercice en trois versions : bases, consolider,
-- approfondir. Eureka peut les proposer à partir du seul texte du cours ; rien n'est envoyé
-- sans que le professeur l'ait relu. L'élève choisit sa version, la fait sur une feuille et
-- dit s'il a réussi. Cela ne compte jamais dans la moyenne.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

create table if not exists public.exercice_classe (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    titre text not null check (char_length(titre) between 1 and 120),
    -- {"bases": {"enonce", "questions": [{"enonce", "indices", "corrige", "reponse", "confirmee"}]}, ...}
    niveaux jsonb not null check (jsonb_typeof(niveaux) = 'object' and pg_column_size(niveaux) <= 200000),
    -- null : brouillon, visible du personnel seulement.
    publie_le timestamptz,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now()
);
create index if not exists exercice_classe_classe_idx on public.exercice_classe (classe_id, created_at desc);
create index if not exists exercice_classe_matiere_idx on public.exercice_classe (matiere_id);
create index if not exists exercice_classe_auteur_idx on public.exercice_classe (auteur_id);

-- Ce que l'élève dit de son travail, pour chaque version faite.
create table if not exists public.exercice_classe_bilan (
    exercice_id uuid not null references public.exercice_classe (id) on delete cascade,
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    niveau text not null check (niveau in ('bases', 'consolider', 'approfondir')),
    bilan text not null check (bilan in ('reussi', 'a_refaire')),
    fait_le timestamptz not null default now(),
    primary key (exercice_id, eleve_id, niveau)
);
create index if not exists exercice_classe_bilan_eleve_idx on public.exercice_classe_bilan (eleve_id);

alter table public.exercice_classe enable row level security;
alter table public.exercice_classe_bilan enable row level security;
revoke all on table public.exercice_classe, public.exercice_classe_bilan from public, anon, authenticated;

-- 1. Le professeur -----------------------------------------------------------------------------------
create or replace function public.lister_exercices_classe(p_classe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or p_classe_id is null
       or not (public.est_vie_scolaire(p_classe_id) or public.can_manage_class(p_classe_id)) then
        raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
    end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                   'id', x.id, 'matiere_id', x.matiere_id, 'matiere', m.nom, 'titre', x.titre, 'publie_le', x.publie_le,
                   'modifiable', public.peut_noter_matiere(p_classe_id, x.matiere_id),
                   'nb_eleves', (select count(*) from public.eleves_de_classe(p_classe_id) e where e.actif),
                   'nb_faits', (select count(distinct b.eleve_id) from public.exercice_classe_bilan b
                                  join public.eleves_de_classe(p_classe_id) e on e.eleve_id = b.eleve_id and e.actif
                                 where b.exercice_id = x.id))
                   order by x.publie_le is not null, x.created_at desc, x.id)
          from public.exercice_classe x
          join public.matiere m on m.id = x.matiere_id
         where x.classe_id = p_classe_id), '[]');
end;
$$;

create or replace function public.lire_exercice_classe(p_exercice_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v public.exercice_classe%rowtype;
begin
    select x.* into v from public.exercice_classe x where x.id = p_exercice_id;
    -- Même réponse pour un exercice inconnu ou d'une autre école.
    if auth.uid() is null or v.id is null
       or not (public.est_vie_scolaire(v.classe_id) or public.can_manage_class(v.classe_id)) then
        raise exception 'Exercice introuvable.' using errcode = 'PT404', detail = 'exercice_introuvable';
    end if;
    return jsonb_build_object(
        'id', v.id, 'matiere_id', v.matiere_id, 'titre', v.titre, 'publie_le', v.publie_le, 'niveaux', v.niveaux,
        'matiere', (select m.nom from public.matiere m where m.id = v.matiere_id),
        'modifiable', public.peut_noter_matiere(v.classe_id, v.matiere_id),
        'eleves', coalesce((
            select jsonb_agg(jsonb_build_object('eleve_id', e.eleve_id, 'nom', e.nom, 'prenom', e.prenom,
                       'bilans', coalesce((select jsonb_object_agg(b.niveau, b.bilan) from public.exercice_classe_bilan b
                                            where b.exercice_id = v.id and b.eleve_id = e.eleve_id), '{}'))
                       order by e.nom, e.prenom, e.eleve_id)
              from public.eleves_de_classe(v.classe_id) e where e.actif), '[]'));
end;
$$;

-- Trois versions complètes, et rien d'autre.
create or replace function public.niveaux_exercice_valides(p_niveaux jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
    v_version jsonb;
    v_question jsonb;
begin
    if jsonb_typeof(p_niveaux) is distinct from 'object' or pg_column_size(p_niveaux) > 200000
       or (select count(*) from jsonb_object_keys(p_niveaux)) <> 3
       or not p_niveaux ?& array['bases', 'consolider', 'approfondir'] then
        return false;
    end if;
    for v_version in select e.value from jsonb_each(p_niveaux) e loop
        if jsonb_typeof(v_version->'enonce') is distinct from 'string'
           or char_length(btrim(v_version->>'enonce')) not between 1 and 4000
           or jsonb_typeof(v_version->'questions') is distinct from 'array'
           or jsonb_array_length(v_version->'questions') not between 1 and 8 then
            return false;
        end if;
        for v_question in select e.value from jsonb_array_elements(v_version->'questions') e loop
            if jsonb_typeof(v_question->'enonce') is distinct from 'string'
               or jsonb_typeof(v_question->'corrige') is distinct from 'string'
               or jsonb_typeof(v_question->'reponse') is distinct from 'string'
               or char_length(btrim(v_question->>'enonce')) not between 1 and 1500
               or char_length(btrim(v_question->>'corrige')) not between 1 and 3000
               or char_length(btrim(v_question->>'reponse')) not between 1 and 500
               or jsonb_typeof(v_question->'indices') is distinct from 'array' then
                return false;
            end if;
            if jsonb_array_length(v_question->'indices') > 3
               or exists (select 1 from jsonb_array_elements(v_question->'indices') i
                           where jsonb_typeof(i.value) <> 'string'
                              or char_length(btrim(i.value #>> '{}')) not between 1 and 800) then
                return false;
            end if;
        end loop;
    end loop;
    return true;
end;
$$;

-- p_exercice_id null : nouveau brouillon.
create or replace function public.enregistrer_exercice_classe(
    p_exercice_id uuid, p_classe_id uuid, p_matiere_id uuid, p_titre text, p_niveaux jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_titre text := btrim(coalesce(p_titre, ''));
    v public.exercice_classe%rowtype;
    v_id uuid;
begin
    perform public.exiger_enseignement(p_classe_id, p_matiere_id);
    if char_length(v_titre) not between 1 and 120 or not public.niveaux_exercice_valides(p_niveaux) then
        raise exception 'Exercice invalide.' using errcode = 'PT422', detail = 'exercice_invalide';
    end if;
    if p_exercice_id is null then
        if (select count(*) from public.exercice_classe x where x.classe_id = p_classe_id) >= 100 then
            raise exception 'Trop d''exercices.' using errcode = 'PT409', detail = 'exercices_pleins';
        end if;
        insert into public.exercice_classe (classe_id, matiere_id, titre, niveaux, auteur_id)
        values (p_classe_id, p_matiere_id, v_titre, p_niveaux, auth.uid()) returning id into v_id;
        return v_id;
    end if;
    select x.* into v from public.exercice_classe x
     where x.id = p_exercice_id and x.classe_id = p_classe_id for update;
    if not found then
        raise exception 'Exercice introuvable.' using errcode = 'PT404', detail = 'exercice_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    -- Des élèves ont pu commencer : l'exercice ne change plus.
    if v.publie_le is not null then
        raise exception 'Exercice déjà envoyé.' using errcode = 'PT409', detail = 'exercice_envoye';
    end if;
    update public.exercice_classe x set titre = v_titre, matiere_id = p_matiere_id, niveaux = p_niveaux where x.id = v.id;
    return v.id;
end;
$$;

create or replace function public.publier_exercice_classe(p_exercice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.exercice_classe%rowtype;
begin
    select x.* into v from public.exercice_classe x where x.id = p_exercice_id for update;
    if not found then
        raise exception 'Exercice introuvable.' using errcode = 'PT404', detail = 'exercice_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    update public.exercice_classe x set publie_le = now() where x.id = v.id and x.publie_le is null;
end;
$$;

create or replace function public.supprimer_exercice_classe(p_exercice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.exercice_classe%rowtype;
begin
    select x.* into v from public.exercice_classe x where x.id = p_exercice_id;
    if not found then
        raise exception 'Exercice introuvable.' using errcode = 'PT404', detail = 'exercice_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    delete from public.exercice_classe x where x.id = v.id;
end;
$$;

-- 2. L'élève -------------------------------------------------------------------------------------------
create or replace function public.mes_exercices_classe()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
begin
    return coalesce((
        select jsonb_agg(jsonb_build_object('id', z.id, 'matiere', z.matiere, 'titre', z.titre,
                   'publie_le', z.publie_le, 'bilans', z.bilans) order by z.bilans <> '{}', z.publie_le desc, z.id)
          from (select x.id, x.titre, x.publie_le, m.nom::text as matiere, b.bilans
                  from public.classes_actives_eleve(v_eleve) a
                  join public.exercice_classe x on x.classe_id = a.classe_id and x.publie_le is not null
                  join public.matiere m on m.id = x.matiere_id
                 cross join lateral (
                    select coalesce(jsonb_object_agg(k.niveau, k.bilan), '{}') as bilans
                      from public.exercice_classe_bilan k where k.exercice_id = x.id and k.eleve_id = v_eleve) b
                 order by b.bilans <> '{}', x.publie_le desc, x.id limit 30) z), '[]');
end;
$$;

create or replace function public.ouvrir_exercice_classe(p_exercice_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
    v public.exercice_classe%rowtype;
begin
    select x.* into v from public.exercice_classe x
      join public.classes_actives_eleve(v_eleve) a on a.classe_id = x.classe_id
     where x.id = p_exercice_id and x.publie_le is not null;
    if not found then
        raise exception 'Exercice introuvable.' using errcode = 'PT404', detail = 'exercice_introuvable';
    end if;
    return jsonb_build_object(
        'id', v.id, 'titre', v.titre, 'matiere_id', v.matiere_id, 'niveaux', v.niveaux,
        'matiere', (select m.nom from public.matiere m where m.id = v.matiere_id),
        'bilans', coalesce((select jsonb_object_agg(b.niveau, b.bilan) from public.exercice_classe_bilan b
                             where b.exercice_id = v.id and b.eleve_id = v_eleve), '{}'));
end;
$$;

create or replace function public.noter_exercice_classe(p_exercice_id uuid, p_niveau text, p_bilan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
begin
    if v_eleve is null or not exists (
        select 1 from public.exercice_classe x join public.classes_actives_eleve(v_eleve) a on a.classe_id = x.classe_id
         where x.id = p_exercice_id and x.publie_le is not null) then
        raise exception 'Exercice introuvable.' using errcode = 'PT404', detail = 'exercice_introuvable';
    end if;
    if p_niveau is null or p_niveau not in ('bases', 'consolider', 'approfondir')
       or p_bilan is null or p_bilan not in ('reussi', 'a_refaire') then
        raise exception 'Bilan invalide.' using errcode = 'PT422', detail = 'bilan_invalide';
    end if;
    insert into public.exercice_classe_bilan as b (exercice_id, eleve_id, niveau, bilan)
    values (p_exercice_id, v_eleve, p_niveau, p_bilan)
    on conflict (exercice_id, eleve_id, niveau) do update set bilan = excluded.bilan, fait_le = now();
end;
$$;

do $$
declare
    f text;
begin
    foreach f in array array[
        'lister_exercices_classe(uuid)', 'lire_exercice_classe(uuid)',
        'enregistrer_exercice_classe(uuid, uuid, uuid, text, jsonb)', 'publier_exercice_classe(uuid)',
        'supprimer_exercice_classe(uuid)', 'mes_exercices_classe()', 'ouvrir_exercice_classe(uuid)',
        'noter_exercice_classe(uuid, text, text)']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;
-- Utile aux fonctions ci-dessus seulement.
revoke all on function public.niveaux_exercice_valides(jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
