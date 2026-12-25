-- =============================================================================
-- 0061 — Chercher partout : tous mes carnets et les cours partagés par mes professeurs
--
-- Une ligne par cours, avec son meilleur extrait. Le titre du cours et celui du carnet comptent
-- aussi. Un cours partagé déjà copié dans un carnet n'apparaît qu'une fois. Rejouable.
-- =============================================================================
begin;

create or replace function public.rechercher_mes_cours(p_requete text, p_limite integer default 12)
returns table (
    origine text,
    carnet_id uuid,
    carnet_titre text,
    source_id uuid,
    passage_id uuid,
    matiere text,
    titre text,
    extrait text,
    rang real
)
language sql
stable
security definer
set search_path = ''
as $$
    with moi as (
        select public.current_eleve_id() as eleve_id
    ),
    requete as (
        select websearch_to_tsquery('public.francais', left(coalesce(p_requete, ''), 300)) as q
    ),
    passages as (
        select distinct on (p.source_id) p.source_id, p.id, p.texte, ts_rank(p.tsv, r.q) as rang
          from public.carnet_passage p cross join moi cross join requete r
         where p.eleve_id = moi.eleve_id and p.tsv @@ r.q
         order by p.source_id, rang desc, p.ordre
    ),
    miens as (
        select 'carnet'::text as origine, c.id as carnet_id, c.titre as carnet_titre, s.id as source_id,
               p.id as passage_id, null::text as matiere, s.titre, p.texte,
               coalesce(p.rang, 0) + 2 * ts_rank(to_tsvector('public.francais', s.titre || ' ' || c.titre), r.q) as rang
          from public.carnet_source s
          join public.carnet c on c.id = s.carnet_id
          cross join moi cross join requete r
          left join passages p on p.source_id = s.id
         where s.eleve_id = moi.eleve_id
           and (p.id is not null or to_tsvector('public.francais', s.titre || ' ' || c.titre) @@ r.q)
    ),
    partages as (
        select 'classe'::text, null::uuid, null::text, null::uuid, null::uuid, m.nom::text, d.titre, d.contenu,
               ts_rank(to_tsvector('public.francais', coalesce(d.contenu, '')), r.q)
                   + 2 * ts_rank(to_tsvector('public.francais', d.titre), r.q)
          from public.document_classe d
          join public.matiere m on m.id = d.matiere_id
          cross join moi cross join requete r
         where d.classe_id in (select a.classe_id from public.classes_actives_eleve(moi.eleve_id) a)
           and to_tsvector('public.francais', d.titre || ' ' || coalesce(d.contenu, '')) @@ r.q
           and not exists (select 1 from public.cours_recupere x
                            where x.document_id = d.id and x.eleve_id = moi.eleve_id)
    ),
    meilleurs as (
        select * from miens union all select * from partages
         order by rang desc, titre, source_id
         limit least(greatest(coalesce(p_limite, 12), 1), 30)
    )
    select b.origine, b.carnet_id, b.carnet_titre, b.source_id, b.passage_id, b.matiere, b.titre,
           case when b.texte is null then null
                else ts_headline('public.francais', b.texte, r.q,
                    'StartSel=⟦, StopSel=⟧, MaxWords=30, MinWords=12, MaxFragments=1') end,
           b.rang::real
      from meilleurs b cross join requete r
     order by b.rang desc, b.titre, b.source_id;
$$;

revoke all on function public.rechercher_mes_cours(text, integer) from public, anon;
grant execute on function public.rechercher_mes_cours(text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
