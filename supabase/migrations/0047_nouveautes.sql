-- =============================================================================
-- 0047 — Fil de nouveautés de l'élève et de ses parents (E5)
--
-- 1. Le fil se calcule à la lecture, à partir des évaluations publiées, des absences et
--    des bulletins publiés. Rien n'est recopié : ce que l'école retire disparaît du fil.
-- 2. Seule la date de dernière lecture est gardée. Une note corrigée ou une nouvelle
--    absence remonte dans le fil.
--
-- Table sans politique RLS : accès par les fonctions uniquement. Rejouable.
-- =============================================================================
begin;

-- 1. Date de chaque absence : refaire l'appel ne doit pas la rajeunir -------------------------
alter table public.appel_absence add column if not exists created_at timestamptz;
update public.appel_absence x set created_at = a.created_at
  from public.appel a where a.id = x.appel_id and x.created_at is null;
alter table public.appel_absence alter column created_at set default now();
alter table public.appel_absence alter column created_at set not null;

create table if not exists public.nouveaute_lue (
    utilisateur_id uuid primary key references public.utilisateur (id) on delete cascade,
    lu_le timestamptz not null
);
comment on table public.nouveaute_lue is 'Dernière lecture du fil de nouveautés, par compte.';
alter table public.nouveaute_lue enable row level security;
revoke all on table public.nouveaute_lue from public, anon, authenticated;

create index if not exists journal_note_correction_idx
    on public.journal_note (evaluation_id, inscription_id) where action = 'note';

-- 2. Le fil ---------------------------------------------------------------------------------------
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
            )
            select jsonb_agg(jsonb_build_object('type', z.type, 'eleve_id', z.eleve_id, 'prenom', z.prenom, 'le', z.le)
                       || z.detail order by z.le desc, z.type, z.detail::text)
              from (select e.* from elements e where e.le >= v_depuis
                     order by e.le desc, e.type, e.detail::text limit 40) z), '[]'));
end;
$$;

-- p_jusqua : l'heure « maintenant » du fil affiché. Ce qui arrive entre-temps reste nouveau.
create or replace function public.marquer_nouveautes_lues(p_jusqua timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Connexion requise.' using errcode = 'PT401', detail = 'connexion_requise';
    end if;
    insert into public.nouveaute_lue as n (utilisateur_id, lu_le)
    values (auth.uid(), least(coalesce(p_jusqua, now()), now()))
    on conflict (utilisateur_id) do update set lu_le = greatest(n.lu_le, excluded.lu_le);
end;
$$;

revoke all on function public.mes_nouveautes() from public, anon;
revoke all on function public.marquer_nouveautes_lues(timestamptz) from public, anon;
grant execute on function public.mes_nouveautes() to authenticated;
grant execute on function public.marquer_nouveautes_lues(timestamptz) to authenticated;

commit;
