-- Diagnostic en lecture seule : politiques RLS actives sur public.matiere.
-- Attendu : matiere_select (eleve_id is null or ... can_write_own_student_data),
-- matiere_write, matiere_personal_insert/update/delete. Rien d'autre.
select policyname as politique,
       cmd        as commande,
       roles      as roles,
       permissive as permissive,
       qual       as condition_lecture,
       with_check as condition_ecriture
from pg_policies
where schemaname = 'public' and tablename = 'matiere'
order by policyname;
