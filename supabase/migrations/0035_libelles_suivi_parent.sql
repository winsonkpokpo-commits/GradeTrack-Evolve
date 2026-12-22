-- 0035 : noms des matieres et des trimestres des notes d'un enfant suivi.
--
-- Un parent au lien actif lit deja toutes les notes de son enfant (0018,
-- can_read_school_note), mais pas les matieres personnelles ni les trimestres
-- de l'enfant (RLS de matiere et trimestre). Sans ces noms, son suivi affiche
-- des notes sans matiere. Cette fonction ne renvoie que les noms des matieres
-- et trimestres references par les notes de l'enfant, au seul parent actif.
-- Aucune table ni politique n'est modifiee. Rejouable.

create or replace function public.lister_libelles_suivi(p_eleve_id uuid)
returns table (genre text, id uuid, nom text, date_debut date)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if not public.is_parent_of_student(p_eleve_id) then
        raise exception 'Aucun lien Parent-eleve actif.'
            using errcode = 'PT403', detail = 'parent_link_required';
    end if;
    return query
        select 'matiere'::text, m.id, m.nom, null::date
          from public.matiere m
         where m.id in (select n.matiere_id from public.note n where n.eleve_id = p_eleve_id)
        union all
        select 'trimestre'::text, t.id, t.nom, t.date_debut
          from public.trimestre t
         where t.id in (select n.trimestre_id from public.note n
                         where n.eleve_id = p_eleve_id and n.trimestre_id is not null);
end;
$$;

revoke all on function public.lister_libelles_suivi(uuid) from public, anon;
grant execute on function public.lister_libelles_suivi(uuid) to authenticated;
