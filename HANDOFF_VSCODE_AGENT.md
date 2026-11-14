# Passation a l'agent VS Code

Date de passation : 14 novembre 2026

## Objectif immediat

Les phases 3.3 a 3.5 sont implementees et validees. La decision de phase 4 est recue : generation deterministe par l'API authentifiee, sans fournisseur externe ni cle privilegiee ; lecture uniquement par l'eleve concerne et l'admin systeme ; insertion uniquement sur les lignes de l'eleve courant.

La tranche backend est preparee localement : `GET /recommandations`, `POST /recommandations/generer`, migration `0009_recommandation_student_access.sql` et tests API/SQL. La migration n'a pas ete executee localement ou en production ; ne rien appliquer a Supabase production sans autorisation distincte. L'interface de recommandations reste a raccorder.

## Changements et validations

- Saisie et liste des notes : creation manuelle, types d'evaluation libres, matieres et periodes personnelles sont disponibles. La periode « semestre » a ete creee et sa persistance apres rechargement a ete verifiee.
- Migrations : l'utilisateur a indique avoir execute 0005. Les migrations 0006 a 0008 ont ensuite ete appliquees a Supabase avec son accord ; l'historique 0001 a 0008 est enregistre.
- Tableau de bord 3.4 : moyennes reelles, moyennes par matiere et evolution chronologique validees avec deux notes connues (moyenne ponderee 15/20, moyennes de 14 et 16, deux points).
- Export 3.5 : le CSV utilise la liste retournee par `/notes` avec les filtres de matiere/periode actifs ; il inclut matiere, periode, note, coefficient, type, date et commentaire. Le bouton PDF utilise l'impression du navigateur et son option « Enregistrer au format PDF ».
- `npm.cmd test -- components/notes/ListeNotes.test.tsx lib/notes/exports.test.ts` : 9 tests passent, dont la neutralisation des cellules CSV interprétables comme formules.
- `npm.cmd run typecheck` : passe.
- `pytest backend/tests/test_note.py -q` : 22 tests passent, dont l'interdiction de lire la note d'un autre eleve.
- Suite backend complete : `backend/tests` : 57 tests passent avec l'interpreteur uv installe et les dependances de `backend/.venv`, dont les 8 tests Phase 4.
- Le test SQL `supabase/tests/recommandation_ia_test.sql` est prepare, mais n'a pas ete execute : le CLI Supabase n'est pas disponible dans cet environnement. Les grants distants n'ont pas ete verifies.
- `git diff --check` : passe.
- Au dernier controle, Next.js repond sur `http://localhost:3000`, FastAPI sur `http://localhost:8000/health` (200), et `/dashboard/notes` affiche la saisie, les notes et les deux actions d'export.
- La roadmap unifiee `.docx` citee dans le rapport n'est pas presente dans le workspace ; le perimetre de phase 4 utilise le resume du rapport : statistiques, recommandations, persistance et gestion des erreurs.
- Revue de normes : OWASP recommande le moindre privilege, le refus par defaut et un controle objet a chaque requete ; Supabase rappelle que grants et RLS sont deux couches distinctes, et que les cles `secret`/`service_role` contournent RLS. Les grants reels de `recommandation_ia` n'ont pas ete verifies sur la base distante.

Le dialogue d'impression et l'enregistrement effectif d'un PDF n'ont pas ete declenches pendant le controle ; ils restent a verifier manuellement si le navigateur cible ne propose pas « Enregistrer au format PDF ».

## Environnement et etat du depot

- Utiliser la racine du depot ouverte dans le workspace, pas un chemin absolu lie au profil d'une machine. Le workspace actuel est `C:\GradeTrack-Evolve`.
- `.env.local` reste ignore par Git ; ne jamais afficher ni committer ses valeurs.
- L'arbre de travail contient des changements preexistants des phases precedentes. Les preserver ; ne pas nettoyer, reinitialiser ou committer automatiquement.
- Le typecheck et les tests cibles sont verifies ; le build complet n'a pas ete relance.

## Commits realises

- `f5c71f4` — support des cles Supabase publishable.
- `558a180` — configuration Supabase locale et role public eleve securise.
- `839f3a0` — tableau de bord de progression et mise a jour du relais.

## Prochaine action

Lancer la suite backend complete, verifier le diff et, si l'environnement le permet, executer les tests SQL sur une base Supabase locale (jamais production). Ensuite, raccorder les recommandations a l'interface eleve avec chargement/vide/erreur, puis actualiser le rapport, ce handoff et la file de taches. Toute application de la migration a Supabase production necessitera une autorisation distincte.

## Fichiers a consulter

- Roadmap/detail du relais : `GradeTrack_Evolve_Rapport_Etat_et_Relais_Codage_FR.md`
- Dashboard : `app/dashboard/page.tsx`, `components/dashboard/progression-dashboard.tsx`
- API des notes : `lib/api/notes.ts`
- Exports : `components/notes/ListeNotes.tsx`, `lib/notes/exports.ts`, `app/globals.css`
- Routes backend : `backend/app/routers/note.py`, `backend/app/routers/matiere.py`
- Recommandations Phase 4 : `backend/app/routers/recommandation.py`, `backend/app/services/recommandation.py`, `backend/app/schemas/recommandation.py`
- Migration et test SQL Phase 4 : `supabase/migrations/0009_recommandation_student_access.sql`, `supabase/tests/recommandation_ia_test.sql`
- Configuration Supabase : `supabase/config.toml`, `supabase/migrations/`

Ne pas supprimer les changements non lies de l'arbre de travail. Garder les secrets locaux hors Git.
