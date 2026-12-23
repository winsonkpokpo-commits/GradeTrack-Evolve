-- =============================================================================
-- 0052 — Supervision du système
--
-- Une fonction de lecture pour l'administrateur système : des nombres par école,
-- les comptes créés, l'usage de l'IA et les demandes en attente.
-- Aucune note, aucun message, aucun nom de personne. Rejouable.
-- =============================================================================
begin;

create or replace function public.supervision_systeme()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_jour constant date := public.aujourdhui_ecole();
    v_lundi constant date := date_trunc('week', v_jour)::date;
begin
    if auth.uid() is null or public.is_admin_systeme() is not true then
        raise exception 'Réservé à l''administrateur système.'
            using errcode = 'PT403', detail = 'supervision_reservee';
    end if;

    return jsonb_build_object(
        'comptes', (
            select jsonb_build_object(
                       'eleves', count(*) filter (where u.role = 'eleve'),
                       'parents', count(*) filter (where u.role = 'parent'),
                       'professeurs', count(*) filter (where u.role = 'professeur'),
                       'directions', count(*) filter (where u.role = 'admin_etablissement'))
              from public.utilisateur u),
        'ecoles', (
            select coalesce(jsonb_agg(to_jsonb(x) order by x.eleves desc, x.nom, x.id), '[]')
              from (
                select e.id, e.nom::text as nom, e.ville::text as ville,
                       (select count(*) from public.classe c
                         where c.etablissement_id = e.id and not c.annee_close) as classes,
                       (select count(distinct p.utilisateur_id) from public.professeur p
                         where p.etablissement_id = e.id) as professeurs,
                       (select count(distinct l.eleve_id)
                          from public.inscription_eleve_classe i
                          join public.liaison_eleve_etablissement l on l.id = i.liaison_id
                          join public.classe c on c.id = i.classe_id and not c.annee_close
                         where i.etablissement_id = e.id and i.statut = 'actif' and l.statut = 'actif') as eleves
                  from public.etablissement e) x),
        -- 8 semaines, du lundi au dimanche ; la dernière est en cours.
        'semaines', (
            select jsonb_agg(jsonb_build_object('debut', s.debut, 'comptes', (
                       select count(*) from public.utilisateur u
                        where (u.created_at at time zone 'Africa/Porto-Novo')::date between s.debut and s.debut + 6))
                       order by s.debut)
              from (select v_lundi - 7 * n as debut from generate_series(0, 7) n) s),
        -- 14 jours, élèves et professeurs ensemble.
        'ia', (
            select jsonb_agg(jsonb_build_object('jour', j.jour, 'demandes',
                       coalesce((select sum(a.nb_generations) from public.usage_ia a where a.jour = j.jour), 0)
                       + coalesce((select sum(b.nb) from public.usage_ia_professeur b where b.jour = j.jour), 0))
                       order by j.jour)
              from (select v_jour - n as jour from generate_series(0, 13) n) j),
        'demandes', (
            select coalesce(jsonb_agg(jsonb_build_object('ecole', x.nom, 'ville', x.ville, 'nb', x.nb, 'depuis', x.depuis)
                                      order by x.depuis, x.nom), '[]')
              from (
                select e.nom::text as nom, e.ville::text as ville, count(*) as nb, min(d.created_at) as depuis
                  from public.demande_admin_etablissement d
                  join public.etablissement e on e.id = d.etablissement_id
                 where d.statut = 'en_attente'
                 group by e.id, e.nom, e.ville) x)
    );
end;
$$;

comment on function public.supervision_systeme() is
    'Nombres pour l''administrateur système : ni note, ni message, ni nom de personne.';
revoke all on function public.supervision_systeme() from public, anon, authenticated;
grant execute on function public.supervision_systeme() to authenticated;

commit;
