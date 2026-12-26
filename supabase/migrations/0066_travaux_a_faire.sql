-- =============================================================================
-- 0066 — L'élève voit tout de suite le travail envoyé par ses professeurs
--
-- mes_travaux_a_faire() : combien d'exercices, de quiz et de séances de rattrapage l'attendent,
-- pour l'accueil et le menu. fil_nouveautes() : le fil de 0056, plus les exercices et les séances.
-- mes_nouveautes() ne change pas : l'API en ligne l'utilise jusqu'à son redéploiement. Rejouable.
-- =============================================================================

create or replace function public.mes_travaux_a_faire()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_eleve uuid := public.current_eleve_id();
    -- Même durée que le fil : un vieux quiz oublié ne reste pas signalé toute l'année.
    v_depuis constant timestamptz := now() - interval '60 days';
begin
    return jsonb_build_object(
        'exercices', (select count(*) from public.classes_actives_eleve(v_eleve) a
                        join public.exercice_classe x on x.classe_id = a.classe_id and x.publie_le >= v_depuis
                       where not exists (select 1 from public.exercice_classe_bilan b
                                          where b.exercice_id = x.id and b.eleve_id = v_eleve)),
        'quiz', (select count(*) from public.classes_actives_eleve(v_eleve) a
                   join public.quiz_classe q on q.classe_id = a.classe_id and q.publie_le >= v_depuis
                  where not exists (select 1 from public.quiz_classe_copie c
                                     where c.quiz_id = q.id and c.eleve_id = v_eleve)),
        'rattrapages', (select count(*) from public.classes_actives_eleve(v_eleve) a
                          join public.quiz_classe q on q.classe_id = a.classe_id
                          join public.rattrapage_classe r on r.quiz_id = q.id and r.publie_le >= v_depuis
                         where jsonb_array_length(public.etapes_rattrapage_eleve(r.id, v_eleve)) > 0
                           and not exists (select 1 from public.rattrapage_copie c
                                            where c.rattrapage_id = r.id and c.eleve_id = v_eleve)));
end;
$$;

create or replace function public.fil_nouveautes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_fil jsonb := public.mes_nouveautes();
    v_moi uuid := public.current_eleve_id();
    v_eleves uuid[];
    v_depuis constant timestamptz := now() - interval '60 days';
begin
    select coalesce(array_agg(x.id), '{}') into v_eleves
      from (select v_moi as id
             union
            select p.eleve_id from public.parent p
             where p.utilisateur_id = auth.uid() and p.statut = 'actif'
               and public.current_user_role() = 'parent') x
     where x.id is not null;

    return v_fil || jsonb_build_object('nouveautes', coalesce((
        with ajouts as (
            select 'exercice' as type, x.id as eleve_id, u.prenom::text as prenom, z.publie_le as le,
                   m.nom::text as matiere, z.titre
              from unnest(v_eleves) x (id)
              join public.eleve e on e.id = x.id
              join public.utilisateur u on u.id = e.utilisateur_id
             cross join lateral public.classes_actives_eleve(x.id) ca
              join public.exercice_classe z on z.classe_id = ca.classe_id and z.publie_le >= v_depuis
              join public.matiere m on m.id = z.matiere_id
            union all
            -- Pour l'élève seulement, et s'il a quelque chose à reprendre.
            select 'rattrapage', v_moi, null, r.publie_le, m.nom::text, q.titre
              from public.classes_actives_eleve(v_moi) ca
              join public.quiz_classe q on q.classe_id = ca.classe_id
              join public.rattrapage_classe r on r.quiz_id = q.id and r.publie_le >= v_depuis
              join public.matiere m on m.id = q.matiere_id
             where jsonb_array_length(public.etapes_rattrapage_eleve(r.id, v_moi)) > 0
        ), tout as (
            select n.value as v, (n.value->>'le')::timestamptz as le from jsonb_array_elements(v_fil->'nouveautes') n
            union all
            select jsonb_build_object('type', a.type, 'eleve_id', a.eleve_id, 'prenom', a.prenom, 'le', a.le,
                       'matiere', a.matiere, 'titre', a.titre), a.le from ajouts a
        )
        select jsonb_agg(z.v order by z.le desc, z.v->>'type', z.v::text)
          from (select t.v, t.le from tout t order by t.le desc, t.v->>'type', t.v::text limit 40) z), '[]'));
end;
$$;

revoke all on function public.mes_travaux_a_faire() from public, anon;
revoke all on function public.fil_nouveautes() from public, anon;
grant execute on function public.mes_travaux_a_faire() to authenticated;
grant execute on function public.fil_nouveautes() to authenticated;

notify pgrst, 'reload schema';
