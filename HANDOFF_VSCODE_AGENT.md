# Passation a l'agent VS Code

Date de passation : 15 novembre 2026

## Objectif immediat

Les phases 3.3 a 3.5 et la tranche UI de phase 4 sont implementees. Pour la phase 5, l'utilisateur a choisi les disponibilites recurrentes hebdomadaires ET ponctuelles. Le code local permet de saisir ces creneaux, de creer des plans et d'ajouter manuellement des seances uniquement dans un creneau disponible. La migration 0010 est presente sur Supabase : la page Planification charge les donnees et son etat vide sans erreur.

La tranche Phase 4 est raccordee : `GET /recommandations`, `POST /recommandations/generer`, le panneau de recommandations du dashboard eleve et les tests API/UI. L'utilisateur confirme avoir execute manuellement la migration `0009_recommandation_student_access.sql` dans Supabase. L'historique distant et les policies/grants effectifs n'ont pas ete verifies ici ; ne pas reappliquer 0009 ni lancer `db push` avant reconciliation de l'historique.

La Phase 6 est implementee : le catalogue affiche les deux ressources initiales, les tags et les avis ; la migration 0011 est presente sur Supabase. L'utilisateur a indique que les erreurs de l'editeur SQL signifiaient que les objets existaient deja. Le correctif fetch affiche les causes probables d'une erreur reseau et permet de reessayer ; FastAPI a ete demarre et `/dashboard/notes` a charge les notes.

## Changements et validations

- Saisie et liste des notes : creation manuelle, types d'evaluation libres, matieres et periodes personnelles sont disponibles. La periode « semestre » a ete creee et sa persistance apres rechargement a ete verifiee.
- Migrations : l'utilisateur a indique avoir execute 0005. Les migrations 0006 a 0008 ont ensuite ete appliquees a Supabase avec son accord ; l'historique 0001 a 0008 est enregistre. Il confirme maintenant avoir execute 0009 manuellement ; son historique distant reste a verifier.
- Tableau de bord 3.4 : moyennes reelles, moyennes par matiere et evolution chronologique validees avec deux notes connues (moyenne ponderee 15/20, moyennes de 14 et 16, deux points).
- Export 3.5 : le CSV utilise la liste retournee par `/notes` avec les filtres de matiere/periode actifs ; il inclut matiere, periode, note, coefficient, type, date et commentaire. Le bouton PDF utilise l'impression du navigateur et son option « Enregistrer au format PDF ».
- Recommandations Phase 4 : panneau dans le dashboard eleve, appels authentifies GET/POST, etats chargement/vide/erreur, generation puis relecture de la liste persistee. Le test navigateur a utilise les moyennes existantes (14/20 et 16/20) : aucune recommandation n'a ete creee car elles depassent le seuil de 10/20.
- Navigation eleve : liens visibles entre « Ma progression » et « Mes notes », avec indication accessible de la page actuelle ; test cible reussi.
- Phase 5 locale : page « Planification » accessible depuis la navigation eleve ; ajout/suppression de disponibilites hebdomadaires ou ponctuelles, creation de plans, creation manuelle de seances, suivi termine/annule. Les seances sont verifiees par le backend contre les disponibilites, les dates du plan et les chevauchements ; le trigger SQL protege aussi les insertions directes via PostgREST.
- Prive : la migration 0010 limite les plans, disponibilites et seances a l'eleve concerne et a l'admin systeme. La page Planification charge sans erreur et affiche qu'aucun creneau/plan n'est encore defini. Le test pgTAP `supabase/tests/planification_test.sql` est prepare mais non execute.
- Phase 6 : catalogue avec tags, recherche/filtrage et feedback utile/pas utile, API FastAPI et page « Ressources ». Les deux ressources initiales s'affichent ; les migrations SQL et donnees necessaires sont presentes sur Supabase. Le test pgTAP n'a pas ete execute.
- Fetch : une connexion refusee vers `localhost:8000` etait due a FastAPI arrete, pas a un refus CORS confirme. Les erreurs reseau indiquent maintenant l'URL de l'API, des pistes backend/CORS et un bouton Reessayer ; apres lancement FastAPI, Notes, Planification et Ressources chargent.
- Notes : l'API DELETE existante est maintenant raccordee a un bouton de suppression avec confirmation native ; annuler a ete verifie dans le navigateur sans modifier les donnees. Les echecs sont annonces et la ligne n'est retiree qu'apres succes.
- Saisie des notes : le champ « Nom de la période » n'est requis que lorsque le panneau d'ajout de période est ouvert. Le champ masqué ne bloque plus l'envoi d'une note ; le test ciblé passe (9/9) et le typecheck passe. Aucune note réelle n'a été soumise pendant cette correction.
- Phase 7 : l'utilisateur rapporte avoir execute 0012 et 0013 dans Supabase ; ces executions n'ont pas ete verifiees independamment. Les API d'invitation (liste, creation, acceptation, annulation), classes gerables et revocation existent. L'interface `/ecole` permet a l'eleve de consulter/ accepter une invitation et au professeur/admin autorise d'en creer ou annuler. La migration 0014 fournit les libelles d'etablissement/classe par deux RPC restreintes ; elle est locale et doit encore etre executee par l'utilisateur avant que ces listes fonctionnent. Son test pgTAP est ajoute mais non execute.
- Historique distant : la CLI Supabase indiquait seulement 0001-0008 ; le SQL Editor ne consigne pas les versions manuellement executees. Ne pas relancer 0012/0013, ne pas utiliser `db push` et ne pas modifier le ledger avant reconciliation. L'application manuelle de 0014 n'est pas encore rapportee.
- Les regles produit restent : sans liaison, l'eleve gere ses referentiels et ses notes ; avec une liaison active, seuls les admins et professeurs autorises gerent les notes officielles, l'eleve les consulte et cree ses plans. Les invitations exigent l'acceptation depuis le compte a l'e-mail verifie correspondant. Les acces sont cloisonnes par classe/etablissement ; la revocation coupe les acces du personnel mais conserve l'historique visible par l'eleve.
- Validation de la tranche scolaire : tests backend cibles 21/21 ; tests UI et navigation 7/7 ; `npm.cmd run typecheck` et `git diff --check` passent. La suite complete backend 72/72 et frontend 43/43 correspond au controle precedent.
- `npm.cmd test -- lib/api/recommandations.test.ts components/dashboard/recommandations-panel.test.tsx lib/api/notes.test.ts` : 11 tests passent.
- `npm.cmd test -- components/notes/ListeNotes.test.tsx lib/notes/exports.test.ts` : 9 tests passent, dont la neutralisation des cellules CSV interprétables comme formules.
- `npm.cmd run typecheck` : passe.
- `pytest backend/tests/test_note.py -q` : 22 tests passent, dont l'interdiction de lire la note d'un autre eleve.
- `pytest backend/tests/test_rest_client.py -q` : 2 tests passent pour l'appel RPC authentifie et la propagation d'erreur Supabase.
- Suite backend complete : `backend/tests` : 72 tests passent avec l'interpreteur uv et les dependances installees.
- Le test SQL `supabase/tests/recommandation_ia_test.sql` est prepare, mais n'a pas ete execute : le CLI Supabase/Docker ne sont pas disponibles. L'application manuelle de 0009 est rapportee par l'utilisateur ; grants, policies et historique distants n'ont pas ete verifies.
- `git diff --check` : passe.
- Au dernier controle du 15 novembre, Next.js repond 200 sur `http://127.0.0.1:3000`, FastAPI `/health` repond 200 sur le port 8000 et le navigateur local affiche `/login`. `/ecole` redirige vers la connexion quand aucun utilisateur n'est connecte. Les deux serveurs sont attaches a la session courante ; ils peuvent s'arreter a sa fermeture. Ne pas afficher les valeurs de `.env.local`.
- La roadmap unifiee `.docx` citee dans le rapport n'est pas presente dans le workspace ; le perimetre de phase 4 utilise le resume du rapport : statistiques, recommandations, persistance et gestion des erreurs.
- Revue de normes : OWASP recommande le moindre privilege, le refus par defaut et un controle objet a chaque requete ; Supabase rappelle que grants et RLS sont deux couches distinctes, et que les cles `secret`/`service_role` contournent RLS. Les grants reels de `recommandation_ia` n'ont pas ete verifies sur la base distante.

Le dialogue d'impression et l'enregistrement effectif d'un PDF n'ont pas ete declenches pendant le controle ; ils restent a verifier manuellement si le navigateur cible ne propose pas « Enregistrer au format PDF ».

## Environnement et etat du depot

- Utiliser la racine du depot ouverte dans le workspace, pas un chemin absolu lie au profil d'une machine. Le workspace actuel est `C:\GradeTrack-Evolve`.
- `.env.local` reste ignore par Git ; ne jamais afficher ni committer ses valeurs.
- La CLI Supabase locale est en version 3.1.0. `supabase migration list --linked` a repondu que la production n'enregistre que 0001 a 0008 ; 0009, 0010 et 0011 sont presentes localement mais absentes de l'historique distant, bien que l'utilisateur rapporte que leurs objets existent. Ne pas lancer `db push` ni reparer cet historique sans confirmation de l'etat des trois migrations.
- L'utilisateur rapporte avoir execute `0012_mode_scolaire_consentement.sql` dans le SQL Editor Supabase. Une nouvelle lecture de l'historique distant montre toujours uniquement 0001 a 0008 : le SQL Editor n'enregistre pas automatiquement les versions dans `supabase_migrations.schema_migrations`. Ne pas reexecuter 0012. Ne pas lancer `db push` tant que 0009-0012 ne sont pas reconciliées.
- `supabase db dump --remote --schema public` n'a pas pu s'executer : Docker/Podman n'est pas installe. Aucun changement de base n'a ete effectue pendant cette verification.
- La commande de lancement ne depend pas du profil utilisateur : depuis la racine du depot, executer `uv run --env-file .env.local --python 3.13 --with-requirements backend\requirements.txt python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000`. `backend\.venv\` est ignore par Git et contient des metadonnees locales.
- L'arbre de travail contient des changements preexistants des phases precedentes. Les preserver ; ne pas nettoyer, reinitialiser ou committer automatiquement.
- Le typecheck et les tests cibles sont verifies ; le build complet n'a pas ete relance.

## Commits realises

- `f5c71f4` — support des cles Supabase publishable.
- `558a180` — configuration Supabase locale et role public eleve securise.
- `839f3a0` — tableau de bord de progression et mise a jour du relais.

## Prochaine action

Prochaine etape : l'utilisateur doit executer `supabase/migrations/0014_mode_scolaire_contexte_invitation.sql` dans Supabase SQL Editor (sans rejouer 0012/0013), puis tester `/ecole` avec un compte eleve dont l'adresse e-mail est verifiee et correspond a l'invitation, ainsi qu'un compte professeur/admin autorise. Le test `supabase/tests/mode_scolaire_rls_test.sql` prevoit 20 assertions mais n'a pas ete execute. La migration 0014 et ses RPC n'ont pas ete appliquees/verifiees sur la base. L'interface de revocation des liaisons actives reste a raccorder ; l'endpoint backend existe. Ne pas utiliser `db push` avant reconciliation du ledger. Aucun commit n'a ete cree. Les phases 5 et 6 restent verifiees par les pages, sans rejouer 0010/0011. Le document `.docx` original de roadmap reste absent.

## Fichiers a consulter

- Roadmap/detail du relais : `GradeTrack_Evolve_Rapport_Etat_et_Relais_Codage_FR.md`
- Dashboard : `app/dashboard/page.tsx`, `components/dashboard/progression-dashboard.tsx`
- Recommandations Phase 4 : `components/dashboard/recommandations-panel.tsx`, `lib/api/recommandations.ts`
- API des notes : `lib/api/notes.ts`
- Formulaire de saisie et test de regression : `components/notes/FormulaireSaisieNote.tsx`, `components/notes/FormulaireSaisieNote.test.tsx`
- Liste et suppression des notes : `components/notes/ListeNotes.tsx`, `components/notes/ListeNotes.test.tsx`
- Exports : `components/notes/ListeNotes.tsx`, `lib/notes/exports.ts`, `app/globals.css`
- Routes backend : `backend/app/routers/note.py`, `backend/app/routers/matiere.py`
- Recommandations Phase 4 : `backend/app/routers/recommandation.py`, `backend/app/services/recommandation.py`, `backend/app/schemas/recommandation.py`
- Planification Phase 5 : `backend/app/routers/planification.py`, `backend/app/schemas/planification.py`, `lib/api/planification.ts`, `components/dashboard/planification-panel.tsx`, `app/dashboard/planification/page.tsx`
- Migration et test SQL Phase 5 : `supabase/migrations/0010_planification_eleve.sql`, `supabase/tests/planification_test.sql`
- Ressources Phase 6 : `backend/app/routers/ressource.py`, `backend/app/schemas/ressource.py`, `lib/api/ressources.ts`, `components/dashboard/ressources-panel.tsx`, `app/dashboard/ressources/page.tsx`
- Migration et test SQL Phase 6 : `supabase/migrations/0011_catalogue_ressources.sql`, `supabase/tests/catalogue_ressources_test.sql`
- Mode scolaire consenti : `supabase/migrations/0012_mode_scolaire_consentement.sql`, `supabase/migrations/0013_mode_scolaire_rls.sql`, `supabase/tests/mode_scolaire_consentement_test.sql`, `supabase/tests/mode_scolaire_rls_test.sql`
- Interface scolaire : `app/ecole/page.tsx`, `components/school/school-consent-panel.tsx`, `lib/api/ecole.ts`, `backend/app/routers/classe.py`
- RPC de contexte scolaire : `supabase/migrations/0014_mode_scolaire_contexte_invitation.sql` (non appliquee ; execution manuelle requise)
- Migration et test SQL Phase 4 : `supabase/migrations/0009_recommandation_student_access.sql`, `supabase/tests/recommandation_ia_test.sql`
- Configuration Supabase : `supabase/config.toml`, `supabase/migrations/`

Ne pas supprimer les changements non lies de l'arbre de travail. Garder les secrets locaux hors Git.
