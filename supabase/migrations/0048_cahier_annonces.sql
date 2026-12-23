-- =============================================================================
-- 0048 — Cahier de texte, documents de classe et annonces (E4, E5)
--
-- 1. Cahier de texte : une ligne par matière et par jour, avec ce qui a été fait et le
--    travail à faire. Écrit par le professeur de la matière, lu par la direction.
-- 2. Documents de classe : un lien ou un texte, partagé par le professeur.
-- 3. Annonces du directeur ou du censeur : toute l'école, un niveau ou une classe.
-- 4. L'élève et ses parents liés lisent tout cela ; l'élève peut cocher un travail fait.
--    Le travail et les annonces entrent dans le fil de nouveautés (0047).
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Tables ----------------------------------------------------------------------------------
create table if not exists public.cahier_texte (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    jour date not null,
    contenu text check (char_length(contenu) between 1 and 4000),
    travail text check (char_length(travail) between 1 and 1000),
    a_rendre_le date,
    -- Dernier changement du travail : date affichée dans le fil des familles.
    travail_le timestamptz,
    auteur_id uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now(),
    constraint cahier_texte_unique unique (classe_id, matiere_id, jour),
    constraint cahier_texte_non_vide check (contenu is not null or travail is not null),
    constraint cahier_texte_travail check (
        (travail is null) = (a_rendre_le is null) and (travail is null) = (travail_le is null)
        and (a_rendre_le is null or a_rendre_le >= jour))
);
create index if not exists cahier_texte_matiere_idx on public.cahier_texte (matiere_id);
create index if not exists cahier_texte_echeance_idx on public.cahier_texte (classe_id, a_rendre_le);

create table if not exists public.travail_fait (
    cahier_id uuid not null references public.cahier_texte (id) on delete cascade,
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    fait_le timestamptz not null default now(),
    primary key (cahier_id, eleve_id)
);
create index if not exists travail_fait_eleve_idx on public.travail_fait (eleve_id);

create table if not exists public.document_classe (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    matiere_id uuid not null references public.matiere (id) on delete cascade,
    titre text not null check (char_length(titre) between 1 and 150),
    url text check (url ~ '^https?://' and char_length(url) <= 2000),
    contenu text check (char_length(contenu) between 1 and 20000),
    auteur_id uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now(),
    constraint document_classe_lien_ou_texte check (num_nonnulls(url, contenu) = 1)
);
create index if not exists document_classe_classe_idx on public.document_classe (classe_id, created_at desc);
create index if not exists document_classe_matiere_idx on public.document_classe (matiere_id);

create table if not exists public.annonce (
    id uuid primary key default gen_random_uuid(),
    etablissement_id uuid not null references public.etablissement (id) on delete cascade,
    -- Les deux null : toute l'école.
    classe_id uuid references public.classe (id) on delete cascade,
    niveau text,
    titre text not null check (char_length(titre) between 1 and 120),
    message text not null check (char_length(message) between 1 and 2000),
    auteur_id uuid references public.utilisateur (id) on delete set null,
    created_at timestamptz not null default now(),
    constraint annonce_une_cible check (num_nonnulls(classe_id, niveau) <= 1)
);
create index if not exists annonce_etablissement_idx on public.annonce (etablissement_id, created_at desc);
create index if not exists annonce_classe_idx on public.annonce (classe_id);

alter table public.cahier_texte enable row level security;
alter table public.travail_fait enable row level security;
alter table public.document_classe enable row level security;
alter table public.annonce enable row level security;
revoke all on table public.cahier_texte, public.travail_fait, public.document_classe, public.annonce
  from public, anon, authenticated;

-- 2. Droits ------------------------------------------------------------------------------------
-- Classes où l'élève est inscrit en ce moment.
create or replace function public.classes_actives_eleve(p_eleve_id uuid)
returns table (classe_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
    select i.classe_id
      from public.liaison_eleve_etablissement l
      join public.inscription_eleve_classe i
        on i.liaison_id = l.id and i.etablissement_id = l.etablissement_id and i.statut = 'actif'
     where l.eleve_id = p_eleve_id and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date);
$$;
-- Aide interne : elle ne vérifie pas qui demande.
revoke all on function public.classes_actives_eleve(uuid) from public, anon, authenticated;

create or replace function public.exiger_enseignement(p_classe_id uuid, p_matiere_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or not public.peut_noter_matiere(p_classe_id, p_matiere_id) then
        raise exception 'Réservé au professeur de la matière.' using errcode = 'PT403', detail = 'cahier_non_autorise';
    end if;
    if exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close) then
        raise exception 'Année close.' using errcode = 'PT409', detail = 'annee_close';
    end if;
end;
$$;

-- 3. Cahier de texte et documents ----------------------------------------------------------------
create or replace function public.lire_cahier(p_classe_id uuid)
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
    return jsonb_build_object(
        'matieres', coalesce((
            select jsonb_agg(jsonb_build_object('matiere_id', m.id, 'nom', m.nom) order by m.nom)
              from public.professeur_matiere pm join public.matiere m on m.id = pm.matiere_id
             where pm.classe_id = p_classe_id and m.code is distinct from 'CON'
               and public.peut_noter_matiere(p_classe_id, m.id)
               and not exists (select 1 from public.classe c where c.id = p_classe_id and c.annee_close)), '[]'),
        'seances', coalesce((
            select jsonb_agg(jsonb_build_object('id', z.id, 'matiere_id', z.matiere_id, 'matiere', z.matiere,
                       'jour', z.jour, 'contenu', z.contenu, 'travail', z.travail, 'a_rendre_le', z.a_rendre_le,
                       'modifiable', public.peut_noter_matiere(p_classe_id, z.matiere_id))
                       order by z.jour desc, z.matiere)
              from (select t.*, m.nom::text as matiere
                      from public.cahier_texte t join public.matiere m on m.id = t.matiere_id
                     where t.classe_id = p_classe_id order by t.jour desc, m.nom limit 200) z), '[]'),
        'documents', coalesce((
            select jsonb_agg(jsonb_build_object('id', z.id, 'matiere_id', z.matiere_id, 'matiere', z.matiere,
                       'titre', z.titre, 'url', z.url, 'contenu', z.contenu, 'le', z.created_at,
                       'modifiable', public.peut_noter_matiere(p_classe_id, z.matiere_id))
                       order by z.created_at desc, z.id)
              from (select d.*, m.nom::text as matiere
                      from public.document_classe d join public.matiere m on m.id = d.matiere_id
                     where d.classe_id = p_classe_id order by d.created_at desc, d.id limit 100) z), '[]'));
end;
$$;

-- Réécrire le même jour remplace la ligne. Les travaux cochés le restent si l'énoncé ne change pas.
create or replace function public.enregistrer_cahier(
    p_classe_id uuid, p_matiere_id uuid, p_jour date, p_contenu text, p_travail text, p_a_rendre_le date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_contenu text := nullif(btrim(p_contenu), '');
    v_travail text := nullif(btrim(p_travail), '');
    v_avant public.cahier_texte%rowtype;
    v_id uuid;
begin
    perform public.exiger_enseignement(p_classe_id, p_matiere_id);
    if p_jour is null or p_jour not between public.aujourdhui_ecole() - 60 and public.aujourdhui_ecole() + 30 then
        raise exception 'Date invalide.' using errcode = 'PT422', detail = 'date_invalide';
    end if;
    if coalesce(v_contenu, v_travail) is null or char_length(v_contenu) > 4000 or char_length(v_travail) > 1000 then
        raise exception 'Texte invalide.' using errcode = 'PT422', detail = 'texte_invalide';
    end if;
    if (v_travail is null) <> (p_a_rendre_le is null) or p_a_rendre_le < p_jour or p_a_rendre_le > p_jour + 120 then
        raise exception 'Échéance invalide.' using errcode = 'PT422', detail = 'echeance_invalide';
    end if;
    select t.* into v_avant from public.cahier_texte t
     where t.classe_id = p_classe_id and t.matiere_id = p_matiere_id and t.jour = p_jour for update;
    insert into public.cahier_texte as t (classe_id, matiere_id, jour, contenu, travail, a_rendre_le, travail_le, auteur_id)
    values (p_classe_id, p_matiere_id, p_jour, v_contenu, v_travail, p_a_rendre_le,
            case when v_travail is not null then now() end, auth.uid())
    on conflict (classe_id, matiere_id, jour) do update
       set contenu = excluded.contenu, travail = excluded.travail, a_rendre_le = excluded.a_rendre_le,
           auteur_id = excluded.auteur_id,
           travail_le = case when (t.travail, t.a_rendre_le) is not distinct from (excluded.travail, excluded.a_rendre_le)
                             then t.travail_le else excluded.travail_le end
    returning t.id into v_id;
    if v_avant.travail is distinct from v_travail then
        delete from public.travail_fait f where f.cahier_id = v_id;
    end if;
    return v_id;
end;
$$;

create or replace function public.supprimer_cahier(p_cahier_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.cahier_texte%rowtype;
begin
    select t.* into v from public.cahier_texte t where t.id = p_cahier_id;
    if not found then
        raise exception 'Séance introuvable.' using errcode = 'PT404', detail = 'cahier_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    delete from public.cahier_texte t where t.id = p_cahier_id;
end;
$$;

create or replace function public.ajouter_document_classe(
    p_classe_id uuid, p_matiere_id uuid, p_titre text, p_url text, p_contenu text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_titre text := btrim(coalesce(p_titre, ''));
    v_url text := nullif(btrim(p_url), '');
    v_contenu text := nullif(btrim(p_contenu), '');
    v_id uuid;
begin
    perform public.exiger_enseignement(p_classe_id, p_matiere_id);
    if char_length(v_titre) not between 1 and 150 or num_nonnulls(v_url, v_contenu) <> 1
       or v_url !~ '^https?://' or char_length(v_url) > 2000 or char_length(v_contenu) > 20000 then
        raise exception 'Document invalide.' using errcode = 'PT422', detail = 'document_invalide';
    end if;
    if (select count(*) from public.document_classe d where d.classe_id = p_classe_id) >= 100 then
        raise exception 'Trop de documents.' using errcode = 'PT409', detail = 'documents_pleins';
    end if;
    insert into public.document_classe (classe_id, matiere_id, titre, url, contenu, auteur_id)
    values (p_classe_id, p_matiere_id, v_titre, v_url, v_contenu, auth.uid()) returning id into v_id;
    return v_id;
end;
$$;

create or replace function public.supprimer_document_classe(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v public.document_classe%rowtype;
begin
    select d.* into v from public.document_classe d where d.id = p_document_id;
    if not found then
        raise exception 'Document introuvable.' using errcode = 'PT404', detail = 'document_introuvable';
    end if;
    perform public.exiger_enseignement(v.classe_id, v.matiere_id);
    delete from public.document_classe d where d.id = p_document_id;
end;
$$;

-- 4. L'élève et ses parents ------------------------------------------------------------------------
create or replace function public.mon_cahier(p_eleve_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := case when p_eleve_id is null then public.current_eleve_id() else p_eleve_id end;
    v_classes uuid[];
begin
    if p_eleve_id is not null and not public.is_parent_of_student(p_eleve_id) then
        raise exception 'Aucun lien Parent-eleve actif.' using errcode = 'PT403', detail = 'parent_link_required';
    end if;
    select coalesce(array_agg(a.classe_id), '{}') into v_classes from public.classes_actives_eleve(v_eleve) a;
    return jsonb_build_object(
        -- À venir, et en retard de 7 jours au plus.
        'travaux', coalesce((
            select jsonb_agg(jsonb_build_object('id', t.id, 'matiere', m.nom, 'travail', t.travail,
                       'a_rendre_le', t.a_rendre_le, 'donne_le', t.jour, 'fait', f.cahier_id is not null)
                       order by t.a_rendre_le, m.nom, t.id)
              from public.cahier_texte t
              join public.matiere m on m.id = t.matiere_id
              left join public.travail_fait f on f.cahier_id = t.id and f.eleve_id = v_eleve
             where t.classe_id = any (v_classes) and t.a_rendre_le >= public.aujourdhui_ecole() - 7), '[]'),
        'seances', coalesce((
            select jsonb_agg(jsonb_build_object('id', t.id, 'matiere', m.nom, 'jour', t.jour, 'contenu', t.contenu)
                       order by t.jour desc, m.nom)
              from public.cahier_texte t join public.matiere m on m.id = t.matiere_id
             where t.classe_id = any (v_classes) and t.contenu is not null
               and t.jour between public.aujourdhui_ecole() - 30 and public.aujourdhui_ecole()), '[]'),
        'documents', coalesce((
            select jsonb_agg(jsonb_build_object('id', d.id, 'matiere_id', m.id, 'matiere', m.nom, 'titre', d.titre,
                       'url', d.url, 'contenu', d.contenu, 'le', d.created_at) order by d.created_at desc, d.id)
              from public.document_classe d join public.matiere m on m.id = d.matiere_id
             where d.classe_id = any (v_classes)), '[]'));
end;
$$;

create or replace function public.cocher_travail(p_cahier_id uuid, p_fait boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
begin
    if v_eleve is null or p_fait is null or not exists (
        select 1 from public.cahier_texte t
          join public.classes_actives_eleve(v_eleve) a on a.classe_id = t.classe_id
         where t.id = p_cahier_id and t.travail is not null) then
        raise exception 'Travail introuvable.' using errcode = 'PT404', detail = 'travail_introuvable';
    end if;
    if p_fait then
        insert into public.travail_fait (cahier_id, eleve_id) values (p_cahier_id, v_eleve) on conflict do nothing;
    else
        delete from public.travail_fait f where f.cahier_id = p_cahier_id and f.eleve_id = v_eleve;
    end if;
end;
$$;

-- 5. Annonces --------------------------------------------------------------------------------------
create or replace function public.publier_annonce(
    p_etablissement_id uuid, p_classe_id uuid, p_niveau text, p_titre text, p_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_titre text := btrim(coalesce(p_titre, ''));
    v_message text := btrim(coalesce(p_message, ''));
    v_niveau text := nullif(btrim(p_niveau), '');
    v_id uuid;
begin
    if auth.uid() is null or not public.is_establishment_admin(p_etablissement_id) then
        raise exception 'Réservé à la direction.' using errcode = 'PT403', detail = 'annonce_reservee';
    end if;
    if char_length(v_titre) not between 1 and 120 or char_length(v_message) not between 1 and 2000 then
        raise exception 'Annonce invalide.' using errcode = 'PT422', detail = 'annonce_invalide';
    end if;
    if num_nonnulls(p_classe_id, v_niveau) > 1
       or (p_classe_id is not null and not exists (
            select 1 from public.classe c where c.id = p_classe_id and c.etablissement_id = p_etablissement_id))
       or (v_niveau is not null and not exists (
            select 1 from public.classe c where c.niveau = v_niveau and c.etablissement_id = p_etablissement_id)) then
        raise exception 'Destinataires invalides.' using errcode = 'PT422', detail = 'cible_invalide';
    end if;
    insert into public.annonce (etablissement_id, classe_id, niveau, titre, message, auteur_id)
    values (p_etablissement_id, p_classe_id, v_niveau, v_titre, v_message, auth.uid()) returning id into v_id;
    return v_id;
end;
$$;

create or replace function public.supprimer_annonce(p_annonce_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_ecole uuid;
begin
    select a.etablissement_id into v_ecole from public.annonce a where a.id = p_annonce_id;
    if not found then
        raise exception 'Annonce introuvable.' using errcode = 'PT404', detail = 'annonce_introuvable';
    end if;
    if auth.uid() is null or not public.is_establishment_admin(v_ecole) then
        raise exception 'Réservé à la direction.' using errcode = 'PT403', detail = 'annonce_reservee';
    end if;
    delete from public.annonce a where a.id = p_annonce_id;
end;
$$;

-- Annonces des écoles où le compte travaille, avec les classes et niveaux qu'il peut viser.
create or replace function public.lister_annonces()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(jsonb_agg(jsonb_build_object(
               'etablissement_id', e.id, 'etablissement', e.nom, 'peut_publier', x.fonction in ('directeur', 'censeur'),
               'classes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom) order by c.nom)
                                      from public.classe c where c.etablissement_id = e.id and not c.annee_close), '[]'),
               'niveaux', coalesce((select jsonb_agg(distinct c.niveau) from public.classe c
                                     where c.etablissement_id = e.id and not c.annee_close and c.niveau is not null), '[]'),
               'annonces', coalesce((
                   select jsonb_agg(jsonb_build_object('id', z.id, 'titre', z.titre, 'message', z.message,
                              'classe', z.classe, 'niveau', z.niveau, 'le', z.created_at) order by z.created_at desc, z.id)
                     from (select a.*, c.nom::text as classe
                             from public.annonce a left join public.classe c on c.id = a.classe_id
                            where a.etablissement_id = e.id order by a.created_at desc, a.id limit 50) z), '[]'))
               order by e.nom, e.id), '[]')
      from public.etablissement e
     cross join lateral (select public.ma_fonction_etablissement(e.id) as fonction) x
     where auth.uid() is not null and not public.is_admin_systeme()
       and (x.fonction is not null or exists (
            select 1 from public.professeur p where p.etablissement_id = e.id and p.utilisateur_id = auth.uid()));
$$;

-- 6. Fil de nouveautés : 0047, plus le travail à faire et les annonces --------------------------------
create or replace function public.mes_nouveautes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleves uuid[];
    v_depuis constant timestamptz := now() - interval '60 days';
begin
    if auth.uid() is null then
        raise exception 'Connexion requise.' using errcode = 'PT401', detail = 'connexion_requise';
    end if;
    -- L'élève lui-même, ou les enfants dont le lien est actif.
    select coalesce(array_agg(x.id), '{}') into v_eleves
      from (select public.current_eleve_id() as id
             union
            select p.eleve_id from public.parent p
             where p.utilisateur_id = auth.uid() and p.statut = 'actif'
               and public.current_user_role() = 'parent') x
     where x.id is not null;

    return jsonb_build_object(
        'lu_le', (select n.lu_le from public.nouveaute_lue n where n.utilisateur_id = auth.uid()),
        'maintenant', now(),
        'nouveautes', coalesce((
            with inscriptions as (
                select i.id, l.eleve_id, u.prenom::text as prenom
                  from public.liaison_eleve_etablissement l
                  join public.inscription_eleve_classe i on i.liaison_id = l.id
                  join public.eleve e on e.id = l.eleve_id
                  join public.utilisateur u on u.id = e.utilisateur_id
                 where l.eleve_id = any (v_eleves)
            ),
            elements as (
                select 'note' as type, i.eleve_id, i.prenom, greatest(v.publiee_le, c.saisie_le) as le,
                       jsonb_build_object('matiere', m.nom, 'evaluation', v.type, 'titre', v.titre,
                           'statut', n.statut, 'valeur', n.valeur, 'bareme', v.bareme,
                           'corrigee', coalesce(c.corrigee, false)) as detail
                  from inscriptions i
                  join public.evaluation_note n on n.inscription_id = i.id
                  join public.evaluation v on v.id = n.evaluation_id and v.publiee_le is not null
                  join public.matiere m on m.id = v.matiere_id
                  left join lateral (
                      -- Première note d'un élève arrivé après la publication : nouvelle, pas corrigée.
                      select max(j.created_at) as saisie_le,
                             bool_or(j.avant is not null and j.created_at > v.publiee_le) as corrigee
                        from public.journal_note j
                       where j.evaluation_id = v.id and j.inscription_id = i.id and j.action = 'note') c on true
                union all
                -- Une ligne par jour, même si l'élève a manqué plusieurs cours.
                select 'absence', i.eleve_id, i.prenom, max(x.created_at),
                       jsonb_build_object('jour', a.jour, 'justifie', bool_and(x.justifie),
                           'absences', count(*) filter (where x.statut = 'absent'),
                           'retards', count(*) filter (where x.statut = 'retard'),
                           'matieres', jsonb_agg(m.nom order by a.heure_debut, m.nom))
                  from inscriptions i
                  join public.appel_absence x on x.inscription_id = i.id
                  join public.appel a on a.id = x.appel_id
                  join public.matiere m on m.id = a.matiere_id
                 group by i.eleve_id, i.prenom, a.jour
                union all
                select 'bulletin', i.eleve_id, i.prenom, p.publie_le,
                       jsonb_build_object('periode', b.contenu->'periode'->>'nom', 'moyenne', b.contenu->'moyenne',
                           'rang', b.contenu->'rang', 'ex_aequo', b.contenu->'ex_aequo')
                  from inscriptions i
                  join public.bulletin b on b.inscription_id = i.id
                  join public.bulletin_periode p on p.trimestre_id = b.trimestre_id and p.publie_le is not null
                union all
                select 'travail', x.id, u.prenom::text, t.travail_le,
                       jsonb_build_object('matiere', m.nom, 'travail', t.travail, 'a_rendre_le', t.a_rendre_le)
                  from unnest(v_eleves) x (id)
                  join public.eleve e on e.id = x.id
                  join public.utilisateur u on u.id = e.utilisateur_id
                 cross join lateral public.classes_actives_eleve(x.id) ca
                  join public.cahier_texte t on t.classe_id = ca.classe_id and t.travail is not null
                  join public.matiere m on m.id = t.matiere_id
                union all
                -- Une seule fois, même si plusieurs enfants sont concernés.
                select 'annonce', (array_agg(x.id order by x.id))[1], null, a.created_at,
                       jsonb_build_object('titre', a.titre, 'message', a.message, 'etablissement', et.nom)
                  from unnest(v_eleves) x (id)
                 cross join lateral public.classes_actives_eleve(x.id) ca
                  join public.classe c on c.id = ca.classe_id
                  join public.etablissement et on et.id = c.etablissement_id
                  join public.annonce a on a.etablissement_id = c.etablissement_id
                   and (a.classe_id is null or a.classe_id = c.id) and (a.niveau is null or a.niveau = c.niveau)
                 group by a.id, et.nom
            )
            select jsonb_agg(jsonb_build_object('type', z.type, 'eleve_id', z.eleve_id, 'prenom', z.prenom, 'le', z.le)
                       || z.detail order by z.le desc, z.type, z.detail::text)
              from (select e.* from elements e where e.le >= v_depuis
                     order by e.le desc, e.type, e.detail::text limit 40) z), '[]'));
end;
$$;

revoke all on function public.exiger_enseignement(uuid, uuid) from public, anon, authenticated;
do $$
declare
    f text;
begin
    foreach f in array array[
        'lire_cahier(uuid)', 'enregistrer_cahier(uuid, uuid, date, text, text, date)', 'supprimer_cahier(uuid)',
        'ajouter_document_classe(uuid, uuid, text, text, text)', 'supprimer_document_classe(uuid)',
        'mon_cahier(uuid)', 'cocher_travail(uuid, boolean)', 'publier_annonce(uuid, uuid, text, text, text)',
        'supprimer_annonce(uuid)', 'lister_annonces()', 'mes_nouveautes()']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;

commit;
