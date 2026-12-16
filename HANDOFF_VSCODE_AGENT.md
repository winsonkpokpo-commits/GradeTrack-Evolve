# Passation a l'agent VS Code

## Mise à jour Phase 8 — invitations Parent et OAuth Google

- L’utilisateur confirme que les migrations `0015` à `0019` sont exécutées sur Supabase. Ne pas rejouer ni modifier `0019`.
- `0020_phase8_demande_lien_parent.sql` est maintenant préparée localement, mais n’est pas appliquée. Elle stocke les invitations, permet une réclamation après connexion Google vérifiée et exige toujours le consentement final de l’élève.
- Lorsqu’un compte Élève réclame une invitation Parent, la RPC bloque la conversion si son profil contient une note, un trimestre personnel/de sa classe ou une liaison établissement. L’API affiche alors clairement : utiliser une adresse e-mail distincte. Un profil vierge peut devenir Parent; ses données restent conservées.
- Audit RLS statique Phase 8 : la lecture directe des notes exige un lien actif; les comptes en attente ou révoqués ne lisent pas les notes. `0020` supprime aussi les anciennes policies d’écriture directe sur `parent`, pour forcer acceptation/révocation via RPC et conserver l’historique.
- `/dashboard` permet d’envoyer une invitation et de la réclamer explicitement; `/suivi` reste en lecture seule après consentement. Les rôles proviennent du profil applicatif en base, jamais des métadonnées publiques.
- Connexion Google via `/auth/google` et `/auth/callback`, en PKCE. En preview Vercel, le callback reprend `VERCEL_URL`; en production, `VERCEL_PROJECT_PRODUCTION_URL`; en local et en fallback, `NEXT_PUBLIC_SITE_URL`. Ces variables Vercel système évitent de réutiliser une valeur `NEXT_PUBLIC_*` figée au build. Les erreurs d’authentification retournent un code `auth_error` affiché sur `/login`; le middleware conserve le motif d’une session perdue après une action ou un callback via `auth_attempt`. Dans Google Cloud, le callback reste `https://<project-ref>.supabase.co/auth/v1/callback`; dans Supabase Redirect URLs, autoriser `/auth/callback` pour le domaine de production et le motif Vercel preview correspondant.
- Vérifications locales complètes : 62 tests Vitest, 111 tests pytest, typecheck et build réussis. Aucun compte réel, migration distante ou pgTAP n’a été exécuté. Tester `0020`, `supabase/tests/phase8_parent_consentement_test.sql` et `supabase/tests/phase8_parent_conversion_test.sql` dans un projet Supabase de staging; Docker local n’est pas disponible.
- Hébergement préparé sans déploiement : `render.yaml` décrit l’API FastAPI de prévisualisation (plan gratuit, région Frankfurt, déploiement automatique désactivé). Sur Render, configurer `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (ou `SUPABASE_ANON_KEY`) et `CORS_ORIGINES`; le backend conserve la compatibilité avec les anciennes variables `NEXT_PUBLIC_*`. Il valide le JWT avec Supabase Auth puis transmet le jeton utilisateur à PostgREST pour appliquer RLS : aucune clé `service_role` ni `SUPABASE_JWT_SECRET` n’est requise. CORS autorise le domaine production et les previews `grade-track-evolve-*.vercel.app`. Sur Vercel, configurer `NEXT_PUBLIC_SUPABASE_URL`, une clé publique Supabase (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` ou `NEXT_PUBLIC_SUPABASE_ANON_KEY`) et `NEXT_PUBLIC_API_URL` (URL Render HTTPS sans slash final); `NEXT_PUBLIC_SITE_URL` est utilisé localement et en fallback, les domaines Vercel système déterminent le callback lorsqu’ils sont disponibles.
- L’utilisateur accepte le plan gratuit uniquement avec des données synthétiques. Ne pas y charger de notes ni de données réelles d’élèves : Vercel Hobby est réservé à un usage personnel/non commercial et ses conditions autorisent l’utilisation du contenu pour l’entraînement de modèles; Render indique que ses instances gratuites ne conviennent pas à la production et s’endorment après 15 minutes d’inactivité. Aucun compte fournisseur, service ni déploiement n’a été créé.
- Références officielles : [conditions Vercel, section « Your Content »](https://vercel.com/legal/terms#your-content) et [limitations Render Free](https://render.com/docs/free).
- Restent : appliquer `0020` en staging et exécuter les deux suites pgTAP; déployer la pré-bêta synthétique seulement après ces vérifications; mesurer la charge sur une cible et une concurrence définies. Les essais de charge ne sont pas déclarés réussis et aucun déploiement n’a été effectué.

## Etat final du 15 décembre 2026 — Fin de la Phase 7 (code local)

- **Modernisation Frontend (Style 3 — Workspace Moderne Contrasté, commit `0eb2568`)** :
  - `components/layout/workspace-shell.tsx` & `command-palette.tsx` (`Ctrl+K`/`⌘K`), cockpit élève interactif (`progression-dashboard.tsx` + `what-if-simulator.tsx`), gestionnaire `/dashboard/notes`, agenda hebdo `/dashboard/planification`, hub `/dashboard/ressources`, auth split-screen (`/login`, `/inscription`).
- **Correctif TLS/CORS FastAPI ↔ Supabase (commit `364bee0`)** :
  - `backend/app/db/rest_client.py` utilise `ssl.create_default_context()` (magasin CA Windows) et convertit `httpx.HTTPError` en `UpstreamError` typée avec en-têtes CORS.
- **Finalisation Phase 7 (Espace Professeur, Notes officielles, EDT officiel, Provenance & Realtime)** :
  - **SQL local (à exécuter manuellement par l'utilisateur sur Supabase)** :
    - `supabase/migrations/0017_phase7_professeur_referentiels_notes.sql` (policies multi-admin `classe`, durcissement `current_user_is_staff_of_student`, RPC `lister_etablissements_admin`, `lister_eleves_classe_scolaire`, `assigner_professeur_classe`, `lister_emploi_du_temps_scolaire_eleve`, publication `supabase_realtime` sur `note`, `emploi_du_temps`, `invitation_eleve_etablissement`).
    - Rappel : vérifier que `0015_fix_liaison_rls_recursion.sql` a bien été exécutée sur Supabase avant ou avec `0017`, et exécuter les tests pgTAP (`supabase/tests/mode_scolaire_rls_test.sql` + `supabase/tests/phase7_professeur_notes_test.sql`) dans une base de test.
  - **Backend FastAPI (`backend/app/routers/classe.py`, `note.py`, `trimestre.py`)** :
    - Gestion de classes (`GET /classes/establishments/admin`, `POST /classes`), liste d'élèves consentis (`GET /classes/{id}/eleves`), affectation professeur (`POST /classes/{id}/professeurs`), maquette pédagogique (`GET/POST/DELETE /classes/{id}/maquette`), trimestres officiels (`GET/POST/DELETE /classes/{id}/trimestres`), emploi du temps officiel (`GET/POST/DELETE /classes/{id}/emploi-du-temps`, `GET /classes/emploi-du-temps/eleve`), notes officielles (`GET/POST/DELETE /classes/{id}/notes`), et provenance côté élève (`GET /notes/provenance`).
  - **Frontend** :
    - `components/school/professor-workspace.tsx` raccordé sur `/classe` (Professeur) et `/administration` (Admin établissement).
    - Provenance `Officielle` / `Personnelle` sur `components/notes/ListeNotes.tsx` (`lib/api/provenance.ts`).
    - Emploi du temps officiel en lecture seule et détection explicite de conflits dans `components/dashboard/planification-panel.tsx` (`lib/planification/conflits.ts`).
    - Abonnement Supabase Realtime (`components/realtime/school-realtime-listener.tsx`) monté dans `WorkspaceShell`.
- **Prochaine étape roadmap** : Exécution manuelle des migrations SQL en attente (`0015` si non jouée + `0017`) et validation pgTAP hors production, puis **Phase 8** (espace Parent `/suivi` en lecture seule avec consentement, audit RLS complet, charge et hébergement).

## Etat final du 5 décembre 2026

- Les suites complètes passent : 50 tests Vitest frontend et 91 tests pytest backend.
- Le build Next.js passe avec 15 routes générées.
- Le mode scolaire désactive maintenant l'entrée, la modification et la suppression manuelles dès qu'une liaison active est en cours.
- Une liaison arrivée à échéance ne bloque plus la saisie personnelle.
- La liste historique conserve les anciennes notes et masque les actions de suppression en mode scolaire actif.
- Aucune modification ni migration Supabase de production n'a été effectuée.
- Le navigateur authentifié a révélé une erreur Supabase `42P17` : récursion infinie entre les policies de `liaison_eleve_etablissement` et `inscription_eleve_classe`.
- La migration corrective locale `0015_fix_liaison_rls_recursion.sql` remplace la branche RLS du personnel par un helper `SECURITY DEFINER`. Elle n'a pas été appliquée à Supabase ; validation pgTAP requise dans une base de test avant toute application.
- Les migrations 0012 à 0014 restent à réconcilier dans le ledger Supabase et les tests pgTAP restent à exécuter sur une base de test.
- Le parcours admin a depuis été implémenté localement : inscription intentionnelle, création d’école + première classe, demandes d’accès, approbation/refus, et plusieurs admins par établissement. Les rôles sont lus depuis le profil applicatif en base; les métadonnées publiques ne confèrent pas de privilèges.
- L’accès aux dossiers élèves reste conditionné à leur acceptation explicite d’une invitation scolaire.
- L’utilisateur indique avoir appliqué `0016_admin_etablissement_onboarding.sql` sur Supabase; l’état distant n’a pas été vérifié ici. Le test pgTAP a été étendu aux contrôles RLS/privilèges admin mais n’a pas été exécuté.
- Validation locale actuelle : `npm.cmd run typecheck`, `npm.cmd test` (53), `npm.cmd run build` et pytest complet (98) passent.

Date de passation : 16 novembre 2026

## Objectif immediat

Les phases 3.3 a 3.5, 4, 5 et 6 sont implementees et validees.
Pour la Phase 7 (Mode scolaire et consentement) :
- Les migrations 0012, 0013 et 0014 sont appliquees et verifiees sur Supabase (fonctions `accept_school_invitation`, `cancel_school_invitation`, `revoke_school_link`, `lister_invitations_scolaires`, `lister_classes_scolaires_gerees` presentes en `SECURITY DEFINER`).
- L'API backend offre :
  - `GET /classes/invitations` : liste des invitations visibles selon le role.
  - `GET /classes/managed` : classes gerables par l'utilisateur.
  - `POST /classes/invitations` : emission d'invitation avec date d'expiration.
  - `POST /classes/invitations/{id}/accept` : acceptation par l'eleve verifie.
  - `POST /classes/invitations/{id}/cancel` : annulation par le personnel autorise.
  - `GET /classes/liaisons` : liste des liaisons actives enrichies (etablissement, classe, eleve, flag `can_revoke`).
  - `POST /classes/liaisons/{id}/revoke` : revocation par l'administration de l'etablissement via la RPC `revoke_school_link`.
- L'interface `/ecole` (`components/school/school-consent-panel.tsx`) permet aux eleves de consulter et accepter leurs invitations, et aux personnels de choisir une classe, creer ou annuler une invitation, et revoquer une liaison active avec confirmation modale native.
- Les serveurs locaux sont en cours d'execution :
  - FastAPI : `http://127.0.0.1:8000` (uvicorn avec Python 3.13 en mode offline).
  - Next.js : `http://localhost:3000` lance avec `$env:NODE_OPTIONS = "--use-system-ca"` pour valider les certificats SSL du magasin Windows vers Supabase.

## Changements et validations (16 novembre 2026)

- TLS / Connexion Supabase : L'erreur `Supabase signup failed: fetch failed` lors de la creation de compte etait causee par le rejet du certificat TLS par le bundle Mozilla interne de Node.js (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`). La resolution consiste a executer Node.js avec `$env:NODE_OPTIONS = "--use-system-ca"`.
- Backend : Ajout du schema `LiaisonScolaireDetailsRead` dans `backend/app/schemas/ecole.py`. Implémentation de `GET /classes/liaisons` dans `backend/app/routers/classe.py` respectant les policies RLS. 4 nouveaux tests ajoutes dans `backend/tests/test_classe.py` (total : 23/23 tests classe, 90/90 tests backend complets).
- Frontend : Ajout de `fetchLiaisonsScolaires` et `revoquerLiaisonScolaire` dans `lib/api/ecole.ts`. Integration de la section "Liaisons scolaires actives" et du dialogue modal de confirmation de revocation dans `components/school/school-consent-panel.tsx`.
- Tests Frontend : 2 nouveaux tests ajoutes dans `components/school/school-consent-panel.test.tsx` avec `cleanup()` apres chaque test (total : 5/5 tests school consent, 49/49 tests frontend complets).
- Typecheck TypeScript : `npm.cmd run typecheck` passe avec 0 erreur.
- Proprete du depot : `git diff --check` passe sans aucun avertissement.

## Environnement et etat du depot

- Workspace : `C:\GradeTrack-Evolve`.
- `.env.local` reste ignore par Git ; ne jamais afficher ni committer ses valeurs.
- La commande de lancement Next.js necessite les certificats systeme : `$env:NODE_OPTIONS = "--use-system-ca"; npm run dev`.
- La commande backend : `uv run --offline --env-file .env.local --python 3.13 --with-requirements backend\requirements.txt python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000`.
- Ne pas lancer `db push` tant que les migrations manuelles (0009-0014) ne sont pas reconciliees formellement dans `supabase_migrations.schema_migrations`.

## Prochaine action

Prochaine etape : Tester le parcours de consentement et de revocation avec des comptes de test reels sur `http://localhost:3000/ecole`, puis appliquer la regle produit desactivant la saisie de notes manuelles pour les eleves disposant d'une liaison scolaire active.

## Fichiers a consulter

- Roadmap/detail du relais : `GradeTrack_Evolve_Rapport_Etat_et_Relais_Codage_FR.md`
- Interface scolaire : `app/ecole/page.tsx`, `components/school/school-consent-panel.tsx`, `lib/api/ecole.ts`
- Routes backend : `backend/app/routers/classe.py`, `backend/app/schemas/ecole.py`
- Tests : `components/school/school-consent-panel.test.tsx`, `backend/tests/test_classe.py`