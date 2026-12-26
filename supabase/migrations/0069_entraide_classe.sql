-- =============================================================================
-- 0069 — L'entraide de la classe
--
-- * Un élève pose une question dans une matière de sa classe ; ses camarades et les adultes
--   de la classe répondent. Personne d'autre ne lit, parents compris.
-- * L'auteur de la question marque ce qui l'a aidé ; le professeur de la matière confirme.
-- * Un message signalé disparaît aussitôt pour les élèves, jusqu'à la décision d'un adulte
--   de la classe : garder ou retirer. Nul ne décide pour son propre message.
-- * Par jour : 5 questions, 30 réponses et 5 signalements par personne.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================

-- 1. Tables ------------------------------------------------------------------------------------
create table if not exists public.entraide_message (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    -- null : c'est une question ; sinon, la question à laquelle ce message répond.
    question_id uuid references public.entraide_message (id) on delete cascade,
    auteur_id uuid not null references public.utilisateur (id) on delete cascade,
    texte text not null check (char_length(texte) between 1 and 1000),
    du_personnel boolean not null default false,
    created_at timestamptz not null default now(),
    -- Question : dernière lecture des réponses par son auteur.
    lu_le timestamptz not null default now(),
    -- Réponse : elle a aidé l'auteur de la question ; le professeur de la matière la confirme.
    utile_le timestamptz,
    confirme_le timestamptz,
    signale_le timestamptz,
    -- Un adulte a gardé le message : un nouveau signalement ne le masque plus.
    garde_le timestamptz,
    retire_le timestamptz,
    retire_par uuid references public.utilisateur (id) on delete set null,
    constraint entraide_message_reponse check (question_id is not null or (utile_le is null and confirme_le is null))
);
create index if not exists entraide_message_classe_idx
    on public.entraide_message (classe_id, created_at desc) where question_id is null;
create index if not exists entraide_message_question_idx on public.entraide_message (question_id, created_at);
create index if not exists entraide_message_auteur_idx on public.entraide_message (auteur_id, created_at);
create index if not exists entraide_message_matiere_idx on public.entraide_message (matiere_id);

create table if not exists public.entraide_signalement (
    message_id uuid not null references public.entraide_message (id) on delete cascade,
    utilisateur_id uuid not null references public.utilisateur (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (message_id, utilisateur_id)
);
create index if not exists entraide_signalement_utilisateur_idx on public.entraide_signalement (utilisateur_id, created_at);

alter table public.entraide_message enable row level security;
alter table public.entraide_signalement enable row level security;
revoke all on table public.entraide_message, public.entraide_signalement from public, anon, authenticated;

-- 2. Droits ------------------------------------------------------------------------------------
-- 'eleve' : inscrit dans la classe ; 'adulte' : professeur de la classe ou direction ; null : personne.
create or replace function public.place_entraide(p_classe_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select case
        when auth.uid() is null or p_classe_id is null then null
        when exists (select 1 from public.classes_actives_eleve(public.current_eleve_id()) a
                      where a.classe_id = p_classe_id) then 'eleve'
        when public.can_manage_class(p_classe_id) and not public.is_admin_systeme() then 'adulte'
    end;
$$;

-- Le message, si la personne connectée peut agir dessus. Un élève n'agit que sur ce qu'il voit.
create or replace function public.entraide_accessible(p_message_id uuid)
returns public.entraide_message
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.entraide_message;
    v_place text;
    v_cache boolean;
begin
    select * into v from public.entraide_message g where g.id = p_message_id for update;
    v_place := public.place_entraide(v.classe_id);
    v_cache := v.retire_le is not null or (v.signale_le is not null and v.garde_le is null)
        or exists (select 1 from public.entraide_message q where q.id = v.question_id
                    and (q.retire_le is not null or (q.signale_le is not null and q.garde_le is null)));
    if v.id is null or v_place is null or (v_place = 'eleve' and v_cache and v.auteur_id <> auth.uid()) then
        raise exception 'Message introuvable.' using errcode = 'PT404', detail = 'entraide_introuvable';
    end if;
    if exists (select 1 from public.classe c where c.id = v.classe_id and c.annee_close) then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
    return v;
end;
$$;

-- 3. Lire --------------------------------------------------------------------------------------
create or replace function public.lire_entraide(p_classe_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_moi uuid := auth.uid();
    v_adulte boolean := p_classe_id is not null and public.place_entraide(p_classe_id) = 'adulte';
    v_classes uuid[];
    v_resultat jsonb;
begin
    if v_adulte then
        v_classes := array[p_classe_id];
    elsif public.current_eleve_id() is not null
          and (p_classe_id is null or public.place_entraide(p_classe_id) = 'eleve') then
        select coalesce(array_agg(a.classe_id), '{}') into v_classes
          from public.classes_actives_eleve(public.current_eleve_id()) a
         where p_classe_id is null or a.classe_id = p_classe_id;
    else
        raise exception 'Classe non accessible.' using errcode = 'PT403', detail = 'entraide_non_autorisee';
    end if;

    with visibles as (
        select g.*,
               case when g.retire_le is not null then 'retire'
                    when g.signale_le is not null and g.garde_le is null then 'verification'
                    else 'visible' end as etat,
               nullif(concat_ws(' ', u.prenom, u.nom), '') as auteur
          from public.entraide_message g
          join public.utilisateur u on u.id = g.auteur_id
         where g.classe_id = any (v_classes)
    ), lisibles as (
        -- Un élève voit encore son propre message masqué, avec la raison.
        select * from visibles v where v_adulte or v.etat = 'visible' or v.auteur_id = v_moi
    ), questions as (
        select * from lisibles l where l.question_id is null order by l.created_at desc, l.id limit 60
    )
    select jsonb_build_object(
        'adulte', v_adulte,
        'classes', coalesce((
            select jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom, 'ouverte', not c.annee_close,
                       'matieres', coalesce((
                           select jsonb_agg(jsonb_build_object('id', m.id, 'nom', m.nom) order by m.nom)
                             from public.matiere m
                            where m.code is distinct from 'CON'
                              and (exists (select 1 from public.maquette_pedagogique k
                                            where k.classe_id = c.id and k.matiere_id = m.id)
                                or exists (select 1 from public.professeur_matiere pm
                                            where pm.classe_id = c.id and pm.matiere_id = m.id))), '[]'))
                       order by c.nom, c.id)
              from public.classe c where c.id = any (v_classes)), '[]'),
        'questions', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', q.id, 'classe_id', q.classe_id, 'matiere', m.nom, 'texte', q.texte, 'le', q.created_at,
                       'auteur', q.auteur, 'du_personnel', q.du_personnel, 'de_moi', q.auteur_id = v_moi, 'etat', q.etat,
                       'peut_confirmer', public.peut_noter_matiere(q.classe_id, q.matiere_id),
                       'reponses', coalesce((
                           select jsonb_agg(jsonb_build_object(
                                      'id', r.id, 'texte', r.texte, 'le', r.created_at, 'auteur', r.auteur,
                                      'du_personnel', r.du_personnel, 'de_moi', r.auteur_id = v_moi, 'etat', r.etat,
                                      'utile', r.utile_le is not null, 'confirmee', r.confirme_le is not null,
                                      'nouvelle', q.auteur_id = v_moi and r.auteur_id <> v_moi and r.created_at > q.lu_le)
                                      order by r.created_at, r.id)
                             from lisibles r where r.question_id = q.id), '[]'))
                       order by q.created_at desc, q.id)
              from questions q join public.matiere m on m.id = q.matiere_id), '[]'))
      into v_resultat;

    update public.entraide_message g set lu_le = now()
     where g.auteur_id = v_moi and g.question_id is null and g.classe_id = any (v_classes)
       and exists (select 1 from public.entraide_message r where r.question_id = g.id and r.created_at > g.lu_le);
    return v_resultat;
end;
$$;

-- Pour l'accueil et les onglets, sans rien marquer comme lu.
create or replace function public.resume_entraide()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_moi uuid := auth.uid();
    v_classes uuid[];
begin
    select coalesce(array_agg(a.classe_id), '{}') into v_classes
      from public.classes_actives_eleve(public.current_eleve_id()) a;
    return jsonb_build_object(
        'ouverte', cardinality(v_classes) > 0,
        'nouvelles_reponses', (
            select count(*) from public.entraide_message q
              join public.entraide_message r on r.question_id = q.id and r.created_at > q.lu_le and r.auteur_id <> v_moi
             where q.auteur_id = v_moi and q.classe_id = any (v_classes) and q.retire_le is null
               and r.retire_le is null and (r.signale_le is null or r.garde_le is not null)),
        -- Questions récentes des camarades, encore sans réponse.
        'attendent', (
            select count(*) from public.entraide_message q
             where q.question_id is null and q.classe_id = any (v_classes) and q.auteur_id <> v_moi
               and q.created_at > now() - interval '14 days'
               and q.retire_le is null and (q.signale_le is null or q.garde_le is not null)
               and not exists (select 1 from public.entraide_message r
                                where r.question_id = q.id and r.retire_le is null)),
        'a_verifier', coalesce((
            select jsonb_object_agg(x.classe_id, x.n)
              from (select g.classe_id, count(*) as n from public.entraide_message g
                     where g.signale_le is not null and g.garde_le is null and g.retire_le is null
                       and g.auteur_id <> v_moi and public.place_entraide(g.classe_id) = 'adulte'
                     group by g.classe_id) x), '{}'));
end;
$$;

-- 4. Écrire ------------------------------------------------------------------------------------
create or replace function public.ecrire_entraide(
    p_classe_id uuid, p_matiere_id uuid, p_question_id uuid, p_texte text, p_du_personnel boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_texte text := btrim(coalesce(p_texte, ''), E' \t\r\n');
    v_id uuid;
begin
    if char_length(v_texte) not between 1 and 1000 then
        raise exception 'Message invalide.' using errcode = 'PT422', detail = 'entraide_invalide';
    end if;
    -- Le verrou empêche deux envois simultanés de dépasser la limite.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('entraide' || auth.uid()::text, 0));
    if (select count(*) from public.entraide_message g
         where g.auteur_id = auth.uid() and (g.question_id is null) = (p_question_id is null)
           and g.created_at > now() - interval '1 day') >= (case when p_question_id is null then 5 else 30 end) then
        raise exception 'Trop de messages.' using errcode = 'PT429',
            detail = case when p_question_id is null then 'entraide_questions_limite' else 'entraide_reponses_limite' end;
    end if;
    insert into public.entraide_message (classe_id, matiere_id, question_id, auteur_id, texte, du_personnel)
    values (p_classe_id, p_matiere_id, p_question_id, auth.uid(), v_texte, p_du_personnel) returning id into v_id;
    return v_id;
end;
$$;

create or replace function public.demander_entraide(p_classe_id uuid, p_matiere_id uuid, p_texte text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
    if public.place_entraide(p_classe_id) is distinct from 'eleve'
       or not exists (select 1 from public.matiere m where m.id = p_matiere_id and m.code is distinct from 'CON'
                        and (exists (select 1 from public.maquette_pedagogique k
                                      where k.classe_id = p_classe_id and k.matiere_id = m.id)
                          or exists (select 1 from public.professeur_matiere pm
                                      where pm.classe_id = p_classe_id and pm.matiere_id = m.id))) then
        raise exception 'Classe ou matière non accessible.' using errcode = 'PT403', detail = 'entraide_non_autorisee';
    end if;
    if exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close) then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
    return public.ecrire_entraide(p_classe_id, p_matiere_id, null, p_texte, false);
end;
$$;

create or replace function public.repondre_entraide(p_question_id uuid, p_texte text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.entraide_message := public.entraide_accessible(p_question_id);
begin
    -- L'auteur d'une question masquée la voit encore, mais n'y ajoute rien.
    if v.question_id is not null or v.retire_le is not null or (v.signale_le is not null and v.garde_le is null) then
        raise exception 'Question introuvable.' using errcode = 'PT404', detail = 'entraide_introuvable';
    end if;
    return public.ecrire_entraide(v.classe_id, v.matiere_id, v.id, p_texte, public.place_entraide(v.classe_id) = 'adulte');
end;
$$;

-- 5. Reconnaître une bonne réponse ---------------------------------------------------------------
create or replace function public.marquer_reponse_utile(p_reponse_id uuid, p_utile boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.entraide_message := public.entraide_accessible(p_reponse_id);
begin
    if v.question_id is null or v.auteur_id = auth.uid()
       or not exists (select 1 from public.entraide_message q where q.id = v.question_id and q.auteur_id = auth.uid()) then
        raise exception 'Réservé à l''auteur de la question.' using errcode = 'PT403', detail = 'entraide_auteur_seul';
    end if;
    update public.entraide_message g set utile_le = case when p_utile then coalesce(g.utile_le, now()) end where g.id = v.id;
end;
$$;

create or replace function public.confirmer_reponse(p_reponse_id uuid, p_confirmee boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.entraide_message := public.entraide_accessible(p_reponse_id);
begin
    if v.question_id is null or not public.peut_noter_matiere(v.classe_id, v.matiere_id) then
        raise exception 'Réservé au professeur de la matière.' using errcode = 'PT403', detail = 'entraide_professeur_seul';
    end if;
    update public.entraide_message g set confirme_le = case when p_confirmee then coalesce(g.confirme_le, now()) end
     where g.id = v.id;
end;
$$;

-- 6. Protéger ------------------------------------------------------------------------------------
create or replace function public.signaler_entraide(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.entraide_message := public.entraide_accessible(p_message_id);
begin
    if v.auteur_id = auth.uid() then
        raise exception 'Message introuvable.' using errcode = 'PT404', detail = 'entraide_introuvable';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('entraide' || auth.uid()::text, 0));
    if (select count(*) from public.entraide_signalement s
         where s.utilisateur_id = auth.uid() and s.created_at > now() - interval '1 day') >= 5 then
        raise exception 'Trop de signalements.' using errcode = 'PT429', detail = 'entraide_signalements_limite';
    end if;
    insert into public.entraide_signalement (message_id, utilisateur_id) values (v.id, auth.uid()) on conflict do nothing;
    update public.entraide_message g set signale_le = coalesce(g.signale_le, now()) where g.id = v.id;
end;
$$;

-- L'auteur retire son message ; un adulte de la classe retire celui de n'importe qui.
create or replace function public.retirer_entraide(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.entraide_message := public.entraide_accessible(p_message_id);
begin
    if v.auteur_id <> auth.uid() and public.place_entraide(v.classe_id) is distinct from 'adulte' then
        raise exception 'Non autorisé.' using errcode = 'PT403', detail = 'entraide_non_autorisee';
    end if;
    update public.entraide_message g set retire_le = now(), retire_par = auth.uid() where g.id = v.id and g.retire_le is null;
end;
$$;

create or replace function public.garder_entraide(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.entraide_message := public.entraide_accessible(p_message_id);
begin
    if v.auteur_id = auth.uid() or public.place_entraide(v.classe_id) is distinct from 'adulte' then
        raise exception 'Non autorisé.' using errcode = 'PT403', detail = 'entraide_non_autorisee';
    end if;
    update public.entraide_message g set garde_le = now()
     where g.id = v.id and g.signale_le is not null and g.garde_le is null and g.retire_le is null;
end;
$$;

do $$
declare
    f text;
begin
    foreach f in array array[
        'lire_entraide(uuid)', 'resume_entraide()', 'demander_entraide(uuid, uuid, text)', 'repondre_entraide(uuid, text)',
        'marquer_reponse_utile(uuid, boolean)', 'confirmer_reponse(uuid, boolean)', 'signaler_entraide(uuid)',
        'retirer_entraide(uuid)', 'garder_entraide(uuid)']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
    -- Aides internes.
    foreach f in array array[
        'place_entraide(uuid)', 'entraide_accessible(uuid)', 'ecrire_entraide(uuid, uuid, uuid, text, boolean)']
    loop
        execute format('revoke all on function public.%s from public, anon, authenticated', f);
    end loop;
end $$;

notify pgrst, 'reload schema';
