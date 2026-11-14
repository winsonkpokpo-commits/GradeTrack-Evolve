# Passation a l'agent VS Code

Date de passation : 14 novembre 2026

## Objectif immediat

Terminer la stabilisation du parcours eleve. La phase 3.3 (creation d'une note, affichage dans la liste, persistance apres rechargement) n'a pas encore ete verifiee manuellement. La phase 3.4 est implemente dans le tableau de bord, mais n'est pas validee dans le navigateur avec des resultats connus.

## Changements deja faits

- Le client Supabase utilise `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, avec repli sur `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Le tableau de bord lit les notes de l'API FastAPI et affiche la moyenne ponderee, les moyennes par matiere, l'evolution chronologique et les etats chargement/erreur/vide.
- La migration `0004_force_public_signup_role_eleve.sql` fixe le role public a `eleve` et le test SQL verifie qu'une metadata forgeant un role admin est ignoree.
- `NEXT_PUBLIC_API_URL` local a ete corrige vers `http://localhost:8000`. `.env.local` est ignore par Git et ne doit pas etre commit.

## Etat de verification

- `npm.cmd run typecheck` : passe.
- `git diff --check` : passe apres correction des espaces du rapport.
- Pas de test navigateur create/list/reload effectue ; pas de validation visuelle du tableau de bord avec donnees connues.
- Lors du controle de l'agent, aucun port local 3000/3001/8000 n'etait visible. L'utilisateur a cependant indique que son site fonctionne ; `EADDRINUSE` dans son terminal signifie que le port 3000 etait deja occupe dans son environnement.
- Le lanceur `python` et `py` n'etait pas disponible dans le terminal de l'agent. Identifier le Python/venv du poste avant de lancer FastAPI.

## Commits realises

- `f5c71f4` — support des cles Supabase publishable.
- `558a180` — configuration Supabase locale et role public eleve securise.
- `839f3a0` — tableau de bord de progression et mise a jour du relais.

## Prochaine action

Dans le navigateur et l'environnement de developpement de l'utilisateur, ne pas relancer Next sur le port 3000 deja occupe. Ouvrir `/dashboard/notes`, creer une note dans une matiere disponible, verifier son apparition, recharger, puis verifier sa persistance. Si l'API ne repond pas, demarrer FastAPI sur le port 8000 avec l'environnement Python du projet et verifier CORS pour l'origine reelle du frontend. Ensuite valider le tableau de bord avec plusieurs notes de deux matieres et des coefficients connus, puis corriger tout ecart de calcul ou d'affichage.

## Fichiers a consulter

- Roadmap/detail du relais : `GradeTrack_Evolve_Rapport_Etat_et_Relais_Codage_FR.md`
- Dashboard : `app/dashboard/page.tsx`, `components/dashboard/progression-dashboard.tsx`
- API des notes : `lib/api/notes.ts`
- Routes backend : `backend/app/routers/note.py`, `backend/app/routers/matiere.py`
- Configuration Supabase : `supabase/config.toml`, `supabase/migrations/`

Ne pas supprimer les changements non lies de l'arbre de travail. Garder les secrets locaux hors Git.
