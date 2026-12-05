# Passation a l'agent VS Code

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