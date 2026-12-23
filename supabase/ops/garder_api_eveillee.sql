-- Garde l'API éveillée en journée : sans visite, l'hébergement gratuit l'endort et le
-- premier affichage prend plus de 30 secondes.
-- À lancer une fois dans l'éditeur SQL de Supabase. Rejouable : la tâche est remplacée.
-- De 6 h à 22 h 50 au Bénin (5 h à 21 h 50 UTC), toutes les 10 minutes : environ
-- 530 heures par mois. Aucune donnée n'est envoyée.
-- Pour arrêter : select cron.unschedule('garder-api-eveillee');

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'garder-api-eveillee',
  '*/10 5-21 * * *',
  $$select net.http_get(
      url := 'https://gradetrack-api-synthetic-preview.onrender.com/health',
      timeout_milliseconds := 60000
    )$$
);

-- Contrôle : une ligne, active = true.
select jobname, schedule, active from cron.job where jobname = 'garder-api-eveillee';
