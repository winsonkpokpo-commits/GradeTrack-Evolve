-- =============================================================================
-- 0068 — Bilan d'un élève pour ses parents et son école
--
-- bilan_eleve() rassemble les faits ; l'API en tire, par des règles, ce qui va, ce qui baisse
-- et quoi faire. Sans classe : le parent lié. Avec une classe : la direction ou un professeur
-- de cette classe, qui ne voit alors que les évaluations publiées de cette classe, jamais les
-- notes personnelles ni les cases cochées par l'élève. Rejouable.
-- =============================================================================

create or replace function public.bilan_eleve(p_eleve_id uuid, p_classe_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_jour constant date := public.aujourdhui_ecole();
    -- L'année scolaire commence en septembre.
    v_rentree constant date := make_date(
        extract(year from v_jour)::integer - case when extract(month from v_jour) < 9 then 1 else 0 end, 9, 1);
    v_depuis constant timestamptz := now() - interval '60 days';
    v_classes uuid[];
begin
    if auth.uid() is null or p_eleve_id is null
       or (p_classe_id is null and not public.is_parent_of_student(p_eleve_id)) then
        raise exception 'Aucun lien Parent-eleve actif.' using errcode = 'PT403', detail = 'parent_link_required';
    end if;
    if p_classe_id is not null then
        if not (public.est_vie_scolaire(p_classe_id) or public.can_manage_class(p_classe_id)) then
            raise exception 'Classe non gérée par ce compte.' using errcode = 'PT403', detail = 'classe_non_geree';
        end if;
        if not exists (select 1 from public.eleves_de_classe(p_classe_id) e where e.eleve_id = p_eleve_id) then
            raise exception 'Élève introuvable.' using errcode = 'PT404', detail = 'eleve_introuvable';
        end if;
        v_classes := array[p_classe_id];
    else
        select coalesce(array_agg(a.classe_id), '{}') into v_classes from public.classes_actives_eleve(p_eleve_id) a;
    end if;

    return (
        with inscriptions as materialized (
            select i.id, i.classe_id
              from public.liaison_eleve_etablissement l
              join public.inscription_eleve_classe i on i.liaison_id = l.id
             where l.eleve_id = p_eleve_id and i.classe_id = any (v_classes)
        ),
        notes as materialized (
            select n.id, n.matiere_id, m.nom::text as matiere, n.valeur, n.coefficient, n.date_evaluation as jour,
                   -- Une absence vaut 0 dans la moyenne, mais ce n'est pas une baisse de niveau.
                   coalesce(x.statut = 'absent', false) as absent,
                   -- Un devoir raté par toute la classe non plus. Sous 5 copies, on ne compare pas.
                   (select case when count(*) >= 5 then round(avg(y.valeur * 20 / v.bareme), 2) end
                      from public.evaluation_note y where y.evaluation_id = v.id and y.statut = 'note') as classe
              from public.note n
              join public.matiere m on m.id = n.matiere_id and m.code is distinct from 'CON'
              left join public.evaluation v on v.id = n.evaluation_id
              left join public.evaluation_note x on x.evaluation_id = v.id and x.inscription_id = n.inscription_id
             where n.eleve_id = p_eleve_id and n.date_evaluation <= v_jour
               and case when p_classe_id is null then n.date_evaluation >= v_rentree
                        else v.classe_id = p_classe_id and v.publiee_le is not null end
        )
        select jsonb_build_object(
            'nom', (select u.nom from public.eleve e join public.utilisateur u on u.id = e.utilisateur_id where e.id = p_eleve_id),
            'prenom', (select u.prenom from public.eleve e join public.utilisateur u on u.id = e.utilisateur_id where e.id = p_eleve_id),
            'classe', (select min(c.nom::text) from public.classe c where c.id = any (v_classes)),
            'etablissement', (select min(b.nom::text) from public.classe c join public.etablissement b on b.id = c.etablissement_id
                               where c.id = any (v_classes)),
            'jour', v_jour,
            'notes', coalesce((
                select jsonb_agg(jsonb_build_object('matiere_id', n.matiere_id, 'matiere', n.matiere, 'valeur', n.valeur,
                           'coefficient', n.coefficient, 'jour', n.jour, 'absent', n.absent, 'classe', n.classe)
                           order by n.jour, n.id) from notes n), '[]'),
            -- Sans appel depuis 30 jours, on ne peut pas dire « aucune absence ».
            'appels', (select count(*) from public.appel a
                        where a.classe_id = any (v_classes) and a.jour between v_jour - 30 and v_jour),
            'absences', (select count(*) from inscriptions i
                           join public.appel_absence x on x.inscription_id = i.id and x.statut = 'absent'
                           join public.appel a on a.id = x.appel_id and a.jour between v_jour - 30 and v_jour),
            'non_justifiees', (select count(*) from inscriptions i
                           join public.appel_absence x on x.inscription_id = i.id and x.statut = 'absent' and not x.justifie
                           join public.appel a on a.id = x.appel_id and a.jour between v_jour - 30 and v_jour),
            'evaluations_manquees', (select count(*) from inscriptions i
                           join public.evaluation_note x on x.inscription_id = i.id and x.statut = 'absent'
                           join public.evaluation v on v.id = x.evaluation_id and v.publiee_le is not null
                            and v.date_evaluation between v_jour - 60 and v_jour),
            'exercices', (select count(*) from public.exercice_classe x
                           where x.classe_id = any (v_classes) and x.publie_le >= v_depuis
                             and not exists (select 1 from public.exercice_classe_bilan b
                                              where b.exercice_id = x.id and b.eleve_id = p_eleve_id)),
            'quiz', (select count(*) from public.quiz_classe q
                      where q.classe_id = any (v_classes) and q.publie_le >= v_depuis
                        and not exists (select 1 from public.quiz_classe_copie c
                                         where c.quiz_id = q.id and c.eleve_id = p_eleve_id)),
            -- La case « fait » appartient à l'élève : ses parents la voient, pas l'école.
            'travaux_en_retard', case when p_classe_id is null then (
                select count(*) from public.cahier_texte t
                 where t.classe_id = any (v_classes) and t.a_rendre_le between v_jour - 7 and v_jour - 1
                   and not exists (select 1 from public.travail_fait f
                                    where f.cahier_id = t.id and f.eleve_id = p_eleve_id)) else 0 end));
end;
$$;

revoke all on function public.bilan_eleve(uuid, uuid) from public, anon;
grant execute on function public.bilan_eleve(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
