# GradeTrack-Evolve

Application de suivi scolaire avec Next.js, FastAPI et Supabase.

## Comptes et accès scolaire

L’inscription publique propose un compte élève ou une demande de compte
administrateur d’établissement. Un admin peut créer un établissement ou demander
à rejoindre une école existante; dans ce dernier cas, un admin déjà autorisé doit
approuver sa demande. Un compte admin ne peut consulter aucun dossier élève sans
l’acceptation explicite de l’invitation scolaire par l’élève.

Le parcours d’onboarding admin nécessite la migration
`supabase/migrations/0016_admin_etablissement_onboarding.sql`. Réconciliez
d’abord les migrations déjà appliquées sur l’instance cible; les migrations et
tests SQL locaux ne sont pas exécutés automatiquement sur Supabase.

## Vérifications locales

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:sql
uv run --offline --env-file .env.local --python 3.13 --with-requirements backend\requirements.txt python -m pytest -q
```

`npm run test:sql` rejoue toutes les migrations sur une base Postgres en mémoire
(PGlite) puis exécute `supabase/tests/*.sql` ; aucune connexion à Supabase. Sous
Windows, lancez les commandes npm depuis `C:\GradeTrack-Evolve` (PowerShell) : un
chemin `c:/` en minuscule fait échouer Vitest.

La CI GitHub (`.github/workflows/ci.yml`) exécute ces mêmes vérifications, avec
pytest et `npm audit`, à chaque push sur `main` et à chaque pull request.
