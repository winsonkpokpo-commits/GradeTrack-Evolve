-- =============================================================================
-- 0050 — Messagerie professeur-parent (E5)
--
-- * Une conversation porte sur un élève, entre un parent dont le lien est actif et un
--   professeur actuel de sa classe. Personne d'autre ne la lit, élève et direction compris.
-- * Lien retiré ou professeur parti : plus personne n'écrit. Le professeur garde la lecture
--   de ses échanges ; un parent dont le lien est retiré la perd.
-- * Un message signalé par son destinataire est montré au directeur et au censeur, avec les
--   3 messages qui le précèdent, et rien de plus.
-- * 30 messages par jour, par personne et par conversation.
--
-- Tables sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

create table if not exists public.conversation_ecole (
    id uuid primary key default gen_random_uuid(),
    etablissement_id uuid not null references public.etablissement (id) on delete cascade,
    eleve_id uuid not null references public.eleve (id) on delete cascade,
    parent_id uuid not null references public.utilisateur (id) on delete cascade,
    professeur_id uuid not null references public.utilisateur (id) on delete cascade,
    parent_lu_le timestamptz not null default '-infinity',
    professeur_lu_le timestamptz not null default '-infinity',
    created_at timestamptz not null default now(),
    constraint conversation_ecole_unique unique (eleve_id, parent_id, professeur_id, etablissement_id),
    constraint conversation_ecole_deux_personnes check (parent_id <> professeur_id)
);
comment on column public.conversation_ecole.professeur_id is 'Compte (utilisateur) du professeur.';
create index if not exists conversation_ecole_parent_idx on public.conversation_ecole (parent_id);
create index if not exists conversation_ecole_professeur_idx on public.conversation_ecole (professeur_id);
create index if not exists conversation_ecole_etablissement_idx on public.conversation_ecole (etablissement_id);

create table if not exists public.message_ecole (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversation_ecole (id) on delete cascade,
    du_professeur boolean not null,
    texte text not null check (char_length(texte) between 1 and 1000),
    created_at timestamptz not null default clock_timestamp(),
    signale_le timestamptz,
    traite_le timestamptz,
    traite_par uuid references public.utilisateur (id) on delete set null,
    constraint message_ecole_traite check (traite_le is null or signale_le is not null)
);
create index if not exists message_ecole_conversation_idx on public.message_ecole (conversation_id, created_at desc);
create index if not exists message_ecole_signale_idx on public.message_ecole (conversation_id) where signale_le is not null;
create index if not exists message_ecole_traite_par_idx on public.message_ecole (traite_par) where traite_par is not null;

alter table public.conversation_ecole enable row level security;
alter table public.message_ecole enable row level security;
revoke all on table public.conversation_ecole, public.message_ecole from public, anon, authenticated;

-- 1. Règles internes ---------------------------------------------------------------------------------
-- Qui peut s'écrire aujourd'hui, du point de vue du compte connecté.
create or replace function public.echanges_permis()
returns table (etablissement_id uuid, eleve_id uuid, parent_id uuid, professeur_id uuid, classe_id uuid, lien text)
language sql
stable
security definer
set search_path = ''
as $$
    select distinct on (c.etablissement_id, p.eleve_id, p.utilisateur_id, pr.utilisateur_id)
           c.etablissement_id, p.eleve_id, p.utilisateur_id, pr.utilisateur_id, c.id, p.lien::text
      from public.parent p
      join public.utilisateur u on u.id = p.utilisateur_id and u.role = 'parent'
      join public.liaison_eleve_etablissement l on l.eleve_id = p.eleve_id and l.statut = 'actif'
       and (l.date_fin is null or l.date_fin >= current_date)
      join public.inscription_eleve_classe i
        on i.liaison_id = l.id and i.etablissement_id = l.etablissement_id and i.statut = 'actif'
      join public.classe c on c.id = i.classe_id and not c.annee_close
      join public.professeur_classe pc on pc.classe_id = c.id
      join public.professeur pr on pr.id = pc.professeur_id and pr.utilisateur_id <> p.utilisateur_id
     where p.statut = 'actif' and auth.uid() in (p.utilisateur_id, pr.utilisateur_id)
     order by c.etablissement_id, p.eleve_id, p.utilisateur_id, pr.utilisateur_id, c.id;
$$;

-- Les conversations que le compte connecté peut lire.
create or replace function public.conversations_lisibles()
returns table (id uuid, etablissement_id uuid, eleve_id uuid, parent_id uuid, professeur_id uuid,
               je_suis_professeur boolean, lu_le timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
    select c.id, c.etablissement_id, c.eleve_id, c.parent_id, c.professeur_id, c.professeur_id = auth.uid(),
           case when c.professeur_id = auth.uid() then c.professeur_lu_le else c.parent_lu_le end
      from public.conversation_ecole c
     where c.professeur_id = auth.uid()
        or (c.parent_id = auth.uid() and public.is_parent_of_student(c.eleve_id));
$$;

revoke all on function public.echanges_permis() from public, anon, authenticated;
revoke all on function public.conversations_lisibles() from public, anon, authenticated;

-- 2. Lire et écrire ------------------------------------------------------------------------------------
-- Conversations et personnes à qui écrire, dans une même liste (id null : rien d'échangé encore).
create or replace function public.mes_conversations()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    with permis as materialized (select * from public.echanges_permis()),
    lisibles as materialized (select * from public.conversations_lisibles()),
    paires as (
        select l.id, coalesce(l.etablissement_id, p.etablissement_id) as etablissement_id,
               coalesce(l.eleve_id, p.eleve_id) as eleve_id,
               coalesce(l.professeur_id, p.professeur_id) as professeur_id,
               coalesce(l.professeur_id, p.professeur_id) = auth.uid() as je_suis_professeur,
               case when coalesce(l.professeur_id, p.professeur_id) = auth.uid()
                    then coalesce(l.parent_id, p.parent_id) else coalesce(l.professeur_id, p.professeur_id) end as autre_id,
               l.lu_le, p.classe_id, p.lien, p.eleve_id is not null as ouverte
          from lisibles l
          full join permis p on p.eleve_id = l.eleve_id and p.parent_id = l.parent_id
           and p.professeur_id = l.professeur_id and p.etablissement_id = l.etablissement_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'eleve_id', x.eleve_id, 'eleve_nom', eu.nom, 'eleve_prenom', eu.prenom,
               'classe', c.nom, 'je_suis_professeur', x.je_suis_professeur,
               'interlocuteur_id', x.autre_id, 'nom', a.nom, 'prenom', a.prenom, 'lien', x.lien,
               'matieres', coalesce((
                   select jsonb_agg(m.nom order by m.nom)
                     from public.professeur pr
                     join public.professeur_matiere pm on pm.professeur_id = pr.id and pm.classe_id = x.classe_id
                     join public.matiere m on m.id = pm.matiere_id
                    where pr.utilisateur_id = x.professeur_id), '[]'),
               'ouverte', x.ouverte, 'non_lus', coalesce(n.nb, 0), 'dernier', d.message)
               order by coalesce(n.nb, 0) > 0 desc, d.le desc nulls last, eu.nom, eu.prenom, a.nom, a.prenom, x.autre_id), '[]')
      from paires x
      join public.eleve e on e.id = x.eleve_id
      join public.utilisateur eu on eu.id = e.utilisateur_id
      join public.utilisateur a on a.id = x.autre_id
      left join public.classe c on c.id = x.classe_id
      left join lateral (
          select count(*) as nb from public.message_ecole g
           where g.conversation_id = x.id and g.du_professeur <> x.je_suis_professeur and g.created_at > x.lu_le) n on true
      left join lateral (
          select g.created_at as le, jsonb_build_object('texte', left(g.texte, 120), 'le', g.created_at,
                     'de_moi', g.du_professeur = x.je_suis_professeur) as message
            from public.message_ecole g where g.conversation_id = x.id order by g.created_at desc, g.id limit 1) d on true;
$$;

create or replace function public.messages_non_lus()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
    select count(*)::integer
      from public.conversations_lisibles() c
      join public.message_ecole g on g.conversation_id = c.id
       and g.du_professeur <> c.je_suis_professeur and g.created_at > c.lu_le;
$$;

-- Les 200 derniers messages, du plus ancien au plus récent. Les ouvrir les marque lus.
create or replace function public.lire_conversation(p_conversation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v record;
    v_messages jsonb;
    v_dernier timestamptz;
begin
    select * into v from public.conversations_lisibles() c where c.id = p_conversation_id;
    -- Même réponse pour une conversation inconnue ou celle d'autres personnes.
    if not found then
        raise exception 'Conversation introuvable.' using errcode = 'PT404', detail = 'conversation_introuvable';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'texte', z.texte, 'le', z.created_at,
               'de_moi', z.du_professeur = v.je_suis_professeur,
               -- L'auteur n'apprend pas que son message est signalé.
               'signale', z.signale_le is not null and z.du_professeur <> v.je_suis_professeur)
               order by z.created_at, z.id desc), '[]'), max(z.created_at)
      into v_messages, v_dernier
      from (select g.* from public.message_ecole g where g.conversation_id = v.id
             order by g.created_at desc, g.id limit 200) z;
    -- Jusqu'au dernier message montré : un message arrivé entre-temps reste non lu.
    if v.je_suis_professeur then
        update public.conversation_ecole c set professeur_lu_le = v_dernier
         where c.id = v.id and c.professeur_lu_le < v_dernier;
    else
        update public.conversation_ecole c set parent_lu_le = v_dernier
         where c.id = v.id and c.parent_lu_le < v_dernier;
    end if;
    return v_messages;
end;
$$;

-- Le premier message ouvre la conversation.
create or replace function public.envoyer_message(p_eleve_id uuid, p_interlocuteur_id uuid, p_texte text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_texte text := btrim(coalesce(p_texte, ''), E' \t\r\n');
    v record;
    v_id uuid;
    v_prof boolean;
begin
    select * into v from public.echanges_permis() x
     where x.eleve_id = p_eleve_id and p_interlocuteur_id in (x.parent_id, x.professeur_id)
       and p_interlocuteur_id <> auth.uid()
     order by x.etablissement_id limit 1;
    if not found then
        raise exception 'Échange non autorisé.' using errcode = 'PT403', detail = 'echange_non_autorise';
    end if;
    if char_length(v_texte) not between 1 and 1000 then
        raise exception 'Message invalide.' using errcode = 'PT422', detail = 'message_invalide';
    end if;
    v_prof := v.professeur_id = auth.uid();
    insert into public.conversation_ecole (etablissement_id, eleve_id, parent_id, professeur_id)
    values (v.etablissement_id, v.eleve_id, v.parent_id, v.professeur_id) on conflict do nothing;
    -- Le verrou empêche deux envois simultanés de dépasser la limite.
    select c.id into v_id from public.conversation_ecole c
     where c.eleve_id = v.eleve_id and c.parent_id = v.parent_id and c.professeur_id = v.professeur_id
       and c.etablissement_id = v.etablissement_id for update;
    if (select count(*) from public.message_ecole g
         where g.conversation_id = v_id and g.du_professeur = v_prof
           and g.created_at > now() - interval '1 day') >= 30 then
        raise exception 'Trop de messages.' using errcode = 'PT429', detail = 'messages_limite';
    end if;
    insert into public.message_ecole (conversation_id, du_professeur, texte) values (v_id, v_prof, v_texte);
    return v_id;
end;
$$;

-- 3. Signaler -------------------------------------------------------------------------------------------
create or replace function public.signaler_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform 1 from public.message_ecole g join public.conversations_lisibles() c on c.id = g.conversation_id
      where g.id = p_message_id and g.du_professeur <> c.je_suis_professeur;
    if not found then
        raise exception 'Message introuvable.' using errcode = 'PT404', detail = 'message_introuvable';
    end if;
    update public.message_ecole g set signale_le = now() where g.id = p_message_id and g.signale_le is null;
end;
$$;

-- Directeur ou censeur de l'école, sans l'administrateur système ni le surveillant.
create or replace function public.traite_les_signalements(p_etablissement_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.etablissement e
                    where e.id = p_etablissement_id and e.admin_utilisateur_id = auth.uid())
        or exists (select 1 from public.admin_etablissement_membre m
                    where m.etablissement_id = p_etablissement_id and m.utilisateur_id = auth.uid()
                      and m.statut = 'actif' and m.fonction in ('directeur', 'censeur'));
$$;
revoke all on function public.traite_les_signalements(uuid) from public, anon, authenticated;

-- À traiter d'abord, puis ceux traités depuis 30 jours.
create or replace function public.lister_signalements()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', g.id, 'etablissement', et.nom, 'texte', g.texte, 'le', g.created_at, 'du_professeur', g.du_professeur,
               'signale_le', g.signale_le, 'traite_le', g.traite_le,
               'eleve', nullif(concat_ws(' ', eu.prenom, eu.nom), ''),
               'parent', nullif(concat_ws(' ', pa.prenom, pa.nom), ''),
               'professeur', nullif(concat_ws(' ', pr.prenom, pr.nom), ''),
               'avant', coalesce((
                   select jsonb_agg(jsonb_build_object('texte', z.texte, 'du_professeur', z.du_professeur) order by z.created_at, z.id)
                     from (select y.* from public.message_ecole y
                            where y.conversation_id = g.conversation_id and y.created_at < g.created_at
                            order by y.created_at desc, y.id desc limit 3) z), '[]'))
               order by g.traite_le is not null, g.signale_le desc, g.id), '[]')
      from public.message_ecole g
      join public.conversation_ecole c on c.id = g.conversation_id
      join public.etablissement et on et.id = c.etablissement_id
      join public.eleve e on e.id = c.eleve_id
      join public.utilisateur eu on eu.id = e.utilisateur_id
      join public.utilisateur pa on pa.id = c.parent_id
      join public.utilisateur pr on pr.id = c.professeur_id
     where g.signale_le is not null and (g.traite_le is null or g.traite_le > now() - interval '30 days')
       and public.traite_les_signalements(c.etablissement_id)
       -- Nul ne traite un signalement qui le concerne.
       and auth.uid() not in (c.parent_id, c.professeur_id);
$$;

create or replace function public.traiter_signalement(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform 1 from public.message_ecole g join public.conversation_ecole c on c.id = g.conversation_id
      where g.id = p_message_id and g.signale_le is not null and public.traite_les_signalements(c.etablissement_id)
        and auth.uid() not in (c.parent_id, c.professeur_id);
    if not found then
        raise exception 'Signalement introuvable.' using errcode = 'PT404', detail = 'signalement_introuvable';
    end if;
    update public.message_ecole g set traite_le = now(), traite_par = auth.uid()
     where g.id = p_message_id and g.traite_le is null;
end;
$$;

do $$
declare
    f text;
begin
    foreach f in array array[
        'mes_conversations()', 'messages_non_lus()', 'lire_conversation(uuid)', 'envoyer_message(uuid, uuid, text)',
        'signaler_message(uuid)', 'lister_signalements()', 'traiter_signalement(uuid)']
    loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;

commit;
