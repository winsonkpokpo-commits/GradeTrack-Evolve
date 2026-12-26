# GradeTrack Evolve
## Rapport d’état du projet et guide de reprise du codage

## Mise à jour du 22 décembre 2026 — Carnet IA, tutorat, vues professeur et parent, CI et audit RLS

Cette section remplace les états plus anciens ci-dessous quand ils se contredisent.

**En ligne (pré-bêta, données synthétiques uniquement)** : frontend sur Vercel (`https://grade-track-evolve.vercel.app`, déploiement à chaque push sur `main`), API FastAPI sur Render (`gradetrack-api-synthetic-preview`, déploiement **manuel** : « Manual Deploy » après chaque push touchant `backend/`). Supabase : projet `pcujwfqiaxojsnfkdtpk`. L’utilisateur applique lui-même toutes les migrations et tous les tests SQL dans l’éditeur Supabase, avec le rôle par défaut (postgres), **sans « Run as »**.

**Migrations** : `0001` à `0063` appliquées en ligne (confirmé par l’utilisateur ; vérifiable avec `supabase/diagnostics/verifier_migrations_appliquees.sql`). Les migrations à partir de `0023` sont rejouables.

**Migrations automatiques** : Supabase est relié au dépôt GitHub (Deploy to production, branche `main`, Automatic branching décoché). Un push sur `main` applique les fichiers de `supabase/migrations` absents de `supabase_migrations.schema_migrations` ; `0001` à `0063`, exécutées à la main, y ont été inscrites avec `supabase/ops/marquer_migrations_appliquees.sql`. `0064`, premier essai, est bien arrivée seule en ligne (vérifié par l’utilisateur le 26 décembre 2026) ; `0065` est en ligne (confirmé le même jour) ; `0066` est partie le 26 décembre 2026 (contrôle Supabase réussi) ; `0067` est en ligne (confirmé le même jour) ; `0068` est partie le 26 décembre 2026 (contrôle Supabase réussi). Règles : tous les tests SQL passent avant le push ; un fichier déjà appliqué ne change plus, on en écrit un nouveau ; ni `begin` ni `commit` dans les nouvelles migrations ; ne plus modifier le schéma dans le SQL Editor. Supabase n’attend pas la CI : une migration doit rester compatible avec l’API en ligne.

**Livré depuis la Phase 8** :
- Carnet d’étude (AI-1/AI-2) : carnets privés, sources texte/lien/PDF découpées en passages, recherche plein texte (`0028`).
- Fiches en révision espacée (boîtes 1 à 5, date du Bénin) et quiz corrigé côté serveur (`0029`).
- Génération IA des fiches et du quiz depuis une source, et « Demander à mon cours » : réponses tirées des seules sources, avec citations vers les passages (`0030`). Fournisseur : Cloudflare Workers AI, modèle `@cf/google/gemma-4-26b-a4b-it` (environ trois fois moins de quota), relais automatique par `@cf/mistralai/mistral-small-3.1-24b-instruct`, offre gratuite. Variables Render `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_AI_TOKEN`. Quota partagé de 20 utilisations IA par élève et par jour. Seuls le texte du cours et la question sont envoyés, jamais nom, e-mail ou notes.
- Points faibles (AI-3, sans migration) : les questions ratées au quiz deviennent automatiquement des fiches (sans doublon), et l’onglet Fiches liste les fiches les plus souvent ratées avec le passage à relire.
- Maîtrise par matière (AI-5, `0031`) : objectif de moyenne privé par matière, note nécessaire au prochain devoir (coefficient habituel de la matière), fiches maîtrisées et à réviser, dernier quiz, carnets liés. Panneau en tête du tableau de bord élève.
- Tutorat adaptatif (AI-4, sans migration) : au quiz, « Comprendre mon erreur » explique la bonne réponse à partir du cours, avec citations (`POST /carnets/{id}/questions/{id}/expliquer`) ; « M’entraîner sur mes erreurs » et « M’entraîner sur ces points » (points faibles) génèrent jusqu’à 5 nouvelles questions ciblées (`POST /carnets/{id}/entrainement`). Les deux comptent dans le quota IA, remboursé en cas d’échec. Un quiz de plus de 10 questions est tiré au hasard à 10 questions. Les onglets du carnet restent montés une fois visités.
- Professeur : onglet « Vue d’ensemble » par défaut dans l’espace professeur (moyenne de la classe, élèves à accompagner sous 10/20, notes saisies, élèves sans note, moyennes par matière avec repère 10/20, tableau complet). Calcul côté client dans `lib/classe/synthese.ts`.
- Parent (`0035`) : résumé de l’enfant (moyenne générale, tendance, dernière note, moyenne par matière) et tableau des notes avec le nom de la matière et du trimestre. La fonction `lister_libelles_suivi` donne ces noms au parent lié et actif seulement ; sans `0035`, l’API retombe sur les noms du catalogue.
- Confort : barre d’onglets en bas de l’écran élève sur téléphone (Progression, Carnets, Révisions, Notes, Plus), encart « Aujourd’hui » toujours visible sur le tableau de bord, squelettes de chargement sans décalage de mise en page.
- Sécurité : `0032` retire six politiques RLS de `matiere` créées hors dépôt. L’une rendait les matières personnelles des élèves visibles de tous, deux autres laissaient tout compte ajouter une matière publique.

**Garde-fous automatiques (CI GitHub Actions à chaque push)** : typecheck, ESLint (`npm run lint`, zéro avertissement), Vitest, build, audit npm, pytest, et tests SQL sur PGlite (`npm run test:sql` : migrations, rejeu des migrations rejouables, tests `supabase/tests/*.sql`). La CI vérifie aussi que `supabase/diagnostics/audit_politiques_rls.sql` décrit exactement les politiques des migrations : après toute migration qui touche aux politiques, lancer `npm run sql:audit` et committer le fichier régénéré.

**Audit RLS de la base en ligne** : exécuter `supabase/diagnostics/audit_politiques_rls.sql` dans Supabase (lecture seule). Résultat attendu : aucune ligne. Chaque ligne signale une politique en trop ou manquante, une RLS désactivée ou une table inconnue.

**Vérifications au 22 décembre 2026** : 242 tests pytest, 184 tests Vitest, typecheck, lint, build et tous les tests SQL passent.

**Audit RLS du 22 décembre 2026** : sept politiques hors dépôt trouvées sur `classe` (`classe_owned_*`) et `parent` (`parent_insert/update/delete`, que `0020` devait supprimer) ; `0033` les retire.

**Suppression de compte (`0034`)** : page `/compte` (lien « Mon compte » sous l’adresse e-mail, dans le menu ouvert par le bouton en haut à droite). Décisions de l’utilisateur : réservée aux comptes élève et parent (professeurs et admins passent par l’établissement), tout est supprimé y compris les notes saisies par un professeur, suppression immédiate après avoir tapé `SUPPRIMER`. La fonction `supprimer_mon_compte` vide d’abord les tables liées sans cascade, puis supprime le profil `public.utilisateur` et l’identifiant `auth.users` (pas de clé étrangère entre les deux).

**Tests de charge** : cible fixée par l’utilisateur, environ 50 élèves simultanés. Script en lecture seule `npm run charge` (`scripts/charge/charge.mjs`) : parcours réaliste des pages élève avec pauses de lecture, sans écriture ni appel IA ; objectif p95 ≤ 1,5 s et moins de 1 % d’erreurs. Compte élève de test sans mot de passe à retenir : `npm run charge:preparer` tire une adresse `@gradetrack.test` (aucun e-mail envoyé) et un mot de passe, écrits dans `.env.charge.local` (ignoré par Git), et génère `scripts/charge/compte_charge.local.sql` (ignoré par Git, empreinte bcrypt seulement) qui crée le compte et des données fictives réalistes ; l’utilisateur l’exécute une fois dans Supabase. `npm run charge:nettoyer` supprime ensuite le compte par la suppression de compte de l’application.

**Pack établissement (E1, terminé côté code)** : roadmap dans `GradeTrack_Evolve_Roadmap_Etablissement_FR.md`, ordre validé E1 → E2 → E3, règles de calcul béninoises vérifiées sur trois bulletins réels. Première tranche (`0036`) : profil d’établissement (Bénin, département, commune, trimestres ou semestres, modifiable par l’admin via `modifier_profil_etablissement`), série de classe, matières EFS et Conduite au catalogue, référentiel prérempli d’après le niveau et la série (`backend/app/services/modeles_referentiel.py`, modifiable ensuite). Deuxième tranche (`0037`) : code de classe (8 caractères, renouvelable, fermable), demande de l’élève après aperçu de la classe, validation par l’admin ou le professeur principal, désignation du professeur principal par l’admin. Tables `code_classe` et `demande_classe` sans politique RLS : accès par fonctions uniquement. QR code de la classe : affiche imprimable (`components/school/affiche-classe.tsx`), lien `/ecole?classe=CODE` (jamais `?code=`, réservé à Supabase Auth), code gardé une heure dans le cookie `gt_classe` pendant la connexion ou l’inscription ; le scan n’affiche que l’aperçu, la demande reste confirmée par l’élève. Troisième tranche (`0038`) : années scolaires (`annee_scolaire`, `annee_periode`, sans politique RLS), périodes communes à toutes les classes, passage à l’année suivante (classes reconduites avec matières, coefficients et professeurs ; répartition des élèves, redoublants compris), année close consultable mais figée. Limites : le passage ne s’annule pas, l’emploi du temps n’est pas recopié. Quatrième tranche (`0039`) : liste de classe collée depuis Excel ou importée en CSV (`liste_eleve`, sans politique RLS, aucun compte créé), rattachement automatique de l’élève à sa ligne quand le nom correspond sans homonyme, manuel sinon ; date de naissance visible de l’admin et du professeur principal seulement. Vue d’ensemble du professeur : courbe mensuelle de la classe (par matière, avec comparaison d’un élève) et répartition des moyennes, calculées avec les règles actuelles, pas encore la formule officielle (E2). Cinquième tranche (`0040`) : équipe de direction (`admin_etablissement_membre.fonction`) : directeur (tout), censeur (classes, professeurs, élèves, notes), surveillant général (consultation). Le surveillant n’a de droits que dans les transactions en lecture seule de PostgREST (GET et fonctions `STABLE`) : toute nouvelle fonction de lecture pour l’administration doit donc être `STABLE`. Le directeur choisit la fonction en acceptant une demande, la change ou retire un membre ; le créateur reste directeur. Répartition proposée par défaut, à confirmer par l’utilisateur. Le secrétariat n’a pas encore de fonction. Sixième tranche (`0041`) : tableau de bord de l’établissement (`tableau_bord_etablissement`, une ligne par classe, sans nom ni note d’élève) : effectif, moyenne, élèves sous 10, points à compléter, par période ou sur l’année. La règle de moyenne est la même que dans `lib/classe/synthese.ts` : modifier les deux ensemble (E2). Les notes d’une classe sont désormais lues par pages (`select_in_complet`) : Supabase plafonne chaque lecture à 1 000 lignes, et l’ancienne lecture prenait les notes de toute l’école.

**Pack établissement (E2, terminé côté code)** : première tranche (`0042`) : évaluations (`evaluation`, `evaluation_note`, `journal_note`, sans politique RLS), type interrogation, devoir ou composition, barème libre. Brouillon : saisies invisibles de l’élève et du parent. Publication : report sur 20 dans `note` (`note.evaluation_id`), absent à 0 et signalé, dispensé sans note. Ces notes ne se modifient que par les fonctions (déclencheur `trg_proteger_note_evaluation`) ; après la première publication, chaque changement est écrit au journal, suppression comprise. Grille `components/school/grille-notes.tsx` : Entrée passe au suivant, enregistrement automatique, notes gardées en attente si l’envoi échoue (page ouverte). La saisie d’une note isolée est retirée ; les anciennes restent affichées et comptées. Limite : les moyennes affichées restent indicatives jusqu’à la tranche 2 (MI, devoir, composition). Règle validée : une matière sans interrogation dans la période est une anomalie à signaler, sans moyenne officielle. Deuxième tranche (`0043`) : l’administration attribue chaque matière d’une classe à un professeur (`professeur_matiere`, sans politique RLS) ; lui seul crée, corrige, publie ou supprime ses évaluations, la direction consulte (décision de l’utilisateur). Une note officielle ne s’écrit plus directement dans `note`. Matières choisies à l’invitation, attribuées à l’acceptation, reprises au passage d’année (`passer_annee_scolaire` est désormais défini dans `0043`). `0044` : moyennes officielles, une seule règle en SQL (`moyennes_officielles`) pour la vue de la classe et le tableau de bord : (moyenne des interrogations + devoirs + composition) / nombre de termes, générale par coefficients, année en trimestres ou semestres, rangs avec ex æquo, matières incomplètes signalées et moyennes « provisoires ». Un dispensé n’est pas compté ; les notes d’avant les évaluations non plus. La courbe mensuelle reste une tendance. Les écrans de l’élève et du parent gardent leur moyenne indicative jusqu’aux bulletins (E3).

**E2, fin** : statistiques sous la grille de saisie (`lib/classe/statistiques.ts` : moyenne avec et sans les absents, extrêmes, élèves sous la moyenne, répartition). Saisie hors connexion : les notes en attente restent sur l’appareil (`lib/classe/notes-en-attente.ts`, sans nom d’élève), repartent seules au retour du réseau, et un conflit est soumis au professeur. Limite : la page et l’évaluation doivent avoir été ouvertes avant la coupure (pas de service worker).

**Pack établissement (E3, terminé côté code)** : `0045`, `backend/app/routers/bulletin.py`, `components/school/bulletins-panel.tsx`, `bulletin-imprimable.tsx`, `mes-bulletins.tsx`. Appréciations et distinctions automatiques, modifiables ; conseil rempli par le professeur principal ou la direction ; décision de fin d’année jamais automatique. Clôture par le directeur ou le censeur : bulletins figés, notes et coefficients verrouillés ; réouverture avec motif, tracée. Publication aux élèves et parents liés. Impression A4 par le navigateur (« Enregistrer au format PDF »). `0045` corrige aussi `0044` : la conduite n’a besoin que d’une note. Non fait : logo, photo, matricule, moyennes par groupe de matières.

**Pack établissement (E4, commencé)** : appel et absences (`0046`, `backend/app/routers/appel.py`, `components/school/appel-panel.tsx`, `absences-ecole.tsx`, `mes-absences.tsx`). L’appel n’enregistre que les absents et les retards ; un appel sans ligne veut dire « tous présents ». Il est fait par le professeur pour sa matière (7 jours en arrière au plus) ou par la vie scolaire (directeur, censeur, surveillant), qui seule justifie : c’est le seul droit d’écriture du surveillant. Le bulletin reprend les heures d’absence (retards exclus, arrondies à l’heure) sauf saisie du conseil ; une période close verrouille ses appels. L’élève et ses parents liés voient les absences dès l’appel. Limite : pas d’appel hors connexion ; la saisie reste à l’écran si l’envoi échoue.

**Fil de nouveautés (E5, commencé)** : `0047`, `backend/app/routers/nouveaute.py`, `components/suivi/fil-nouveautes.tsx`, sur le tableau de bord de l’élève et le suivi parent. Notes publiées ou corrigées, absences groupées par jour et bulletins publiés des 60 derniers jours (40 au plus). Le fil est calculé à la lecture, rien n’est recopié : ce que l’école retire disparaît. Seule la date de dernière lecture est gardée (`nouveaute_lue`) ; afficher le fil le marque lu. Pas encore d’e-mail : service gratuit et accord du parent à décider.

**Cahier de texte, documents et annonces (E4 terminé, E5 en cours)** : `0048`, `backend/app/routers/cahier.py`, `lib/classe/cahier.ts`, `components/school/cahier-panel.tsx` (professeur), `mon-cahier.tsx` (élève et parent), `annonces-panel.tsx` (direction, lecture par les professeurs), `pastille-matiere.tsx` (couleur et icône par matière). Une séance par matière et par jour, écrite par le seul professeur de la matière. L’élève peut cocher un travail ; si l’énoncé change, la coche tombe. Un document (lien ou texte) s’ajoute au carnet de la matière. Annonces du directeur et du censeur : école, niveau ou classe. Travail et annonces entrent dans le fil.

**Portée décidée par l’utilisateur (23 décembre 2026)** : compléter toute la roadmap (E4 à E8) sur l’hébergement gratuit, avec des données fictives ; pas de pilote réel sans financement. Les écrans doivent être très visuels et intuitifs.

**Élèves à surveiller et quiz de classe (E6)** : `0049`, `backend/app/routers/quiz_classe.py`, `lib/api/quiz-classe.ts`, `components/school/eleves-a-surveiller.tsx`, `quiz-classe-panel.tsx` (professeur), `mes-quiz.tsx` (élève ; score seul pour le parent).
- Signaux calculés sans IA, avec leur raison : baisse d’au moins 3 points sur les deux dernières notes d’une matière (comparée à la classe dès 5 élèves), moyenne sur 90 jours sous 10, 2 absences non justifiées ou 4 absences en 30 jours, 2 évaluations manquées en 60 jours. Lus par les professeurs de la classe et la direction seulement.
- Quiz : proposé par l’IA à partir du seul texte du cours (10 propositions par jour et par professeur), relu, puis envoyé par le professeur de la matière. Une seule copie par élève, corrigée en base ; les bonnes réponses ne sont transmises qu’après. Jamais compté dans la moyenne.
- Résultats : questions les plus ratées d’abord. « À réexpliquer » sous 50 % de réussite, « Fragile » sous 75 %.

**Messagerie professeur-parent (E5)** : `0050`, `backend/app/routers/messagerie.py`, `lib/api/messagerie.ts`, `components/messagerie/`, pages `/suivi/messages` et `/classe/messages`, `components/school/signalements.tsx` (direction).
- Une conversation par élève, parent (lien actif) et professeur actuel de sa classe. Lien retiré ou professeur parti : lecture seule pour le professeur, et pour le parent tant que son lien est actif.
- Le destinataire peut signaler un message : le directeur et le censeur le lisent avec les 3 précédents, rien d’autre. L’auteur n’est pas prévenu. Nul ne traite un signalement qui le concerne.
- 30 messages par jour, par personne et par conversation. Actualisation toutes les 20 secondes quand la page est affichée. Supprimer son compte efface ses échanges.

**Exports Excel et journal des téléchargements (E7)** : `0051`, `backend/app/routers/exports.py`, `backend/app/services/classeur.py` (openpyxl), `components/school/exports-panel.tsx`, `journal-exports.tsx`.
- Liste : professeurs de la classe et direction (date de naissance pour la direction et le professeur principal). Notes d’une matière : son professeur et la direction. Moyennes avec rangs, et absences : direction seulement.
- `exporter_classe` lit les données et inscrit le téléchargement dans la même transaction. Le journal (qui, quoi, quand) est lu par le directeur seul.

**Supervision du système (E7)** : `0052`, `backend/app/routers/supervision.py`, `components/admin/supervision.tsx`, page `/admin`.
- `supervision_systeme()` ne rend que des nombres : écoles, comptes par semaine, demandes à l’IA par jour, accès en attente. Aucun nom de personne, vérifié par le test SQL.

**Bulletins complets** : `0053`, `backend/app/routers/fiche_eleve.py`, `components/school/fiches-eleves-panel.tsx`, `logo-etablissement.tsx`.
- Matricule sur la liste de la classe (importé, suit l’élève d’une année à l’autre, figé dans le bulletin clôturé). Moyennes par groupe : littéraires (FRA, ANG, LV2, HGE, PHI), scientifiques (MAT, PHC, SVT), autres ; un bulletin déjà clôturé garde son ancienne présentation.
- Logo (directeur, censeur) et photos (direction, professeur principal) réduits dans le navigateur (`lib/ecole/image.ts`), gardés en base et contrôlés par `image_valide`, lus seulement à l’ouverture d’un bulletin ou des fiches. Pas de vraie photo d’élève sur l’hébergement gratuit.

**Boutons** : les actions utilisent `components/ui/boutons.ts` ; le soulignement est réservé aux liens dans une phrase et aux adresses.

**Aperçu des liens** : `components/ui/apercu-lien.tsx` et `lib/ressources/miniatures.ts`. Les images du catalogue sont livrées dans `public/ressources/` ; un site sans image reçoit la couleur et l’icône de la matière. Ajouter un site : une image `<site>.webp` de 480 × 270 et son nom dans la liste.

**Travail à faire** : un travail coché quitte la liste, s’annule d’un geste et se retrouve dans « Déjà fait ».

**École de démonstration** : `supabase/demo/creer_ecole_demo.sql` et `supprimer_ecole_demo.sql`, à lancer à la main dans Supabase.
- `ajouter_carnets_demo.sql` donne ensuite à chaque élève deux carnets de son niveau, avec cours, fiches, quiz et scores (rejouable, sans mot de passe).
- 3 classes, 36 élèves, 8 professeurs, 3 membres de direction, 6 parents, un élève sans école, notes publiées, absences, cahier, messages. Adresses en `@demo.gradetrack.test`.
- Les mots de passe se choisissent dans l’éditeur Supabase, jamais dans le dépôt. `npm run test:sql` vérifie que la suppression ne laisse rien et garde les vrais comptes.

**Téléphone** : « Mes notes » passe en cartes quand la place manque (requête de conteneur, l’impression garde le tableau). Objectif par matière : bouton, jauge et choix en un geste.

**Accueil élève** : `components/dashboard/accueil-eleve.tsx`. Ordre : travail du jour, moyenne, cahiers, évolution, conseils, parents.
- `cahiers.tsx` : un cahier de la couleur de la matière, la moyenne sur l’étiquette. Ouvert, il réunit les notes, l’objectif, les fiches et les carnets (`SuiviMatiere`). Il remplace les anciennes listes « Maîtrise » et « Moyennes par matière ».
- `regle.tsx` : la moyenne et l’objectif sur une règle de 0 à 20. (Remplacé depuis, voir « Nouveau style » ci-dessous.)

**Nouveau style (24 décembre 2026)**, choisi par l’utilisateur sur maquette (« essai 3 »), les 3 étapes sont faites :
- `tailwind.config.ts` : l’échelle `indigo` devient le bleu nuit de GradeTrack ; fonds doux `sauge`, `sable`, `terre`. Polices Figtree (texte) et Bricolage Grotesque (titres, `font-titre`).
- `app/page.tsx` : page de présentation publique (`/` est dans `PUBLIC_PATHS`) ; une personne connectée va toujours vers son espace.
- `components/layout/workspace-shell.tsx` : menu en haut pour tous les rôles, menu latéral en `<dialog>`. `components/ui/photo.tsx` : photo sous voile. Photos et licences dans `public/photos/CREDITS.txt`.
- Espace élève : photo d’accueil et moyenne côte à côte, matières en photos (`cahiers.tsx`).
- Briques communes : `components/ui/onglets.tsx` (onglets au clavier), `barres.tsx` (moyennes sur 20 en bleu nuit), `accueil-photo.tsx` (photo d’accueil).
- Parent : `parent-followup.tsx`, un bouton par enfant, moyenne par matière, nouveautés, absences, bulletins.
- Professeur : `professor-workspace.tsx`, un bouton par classe, `appel-du-jour.tsx` ; code, liste et photos dans l’onglet « Élèves » (le nombre de demandes d’entrée s’affiche dessus), matières et périodes dans « Réglages ».
- Direction : `administration-ecole.tsx`, cinq rubriques (Aujourd’hui, Classes, Annonces, Équipe, École), chargées seulement quand on les ouvre.
- Supervision : `components/admin/supervision.tsx` ; une école sans classe ou sans professeur passe en jaune.
- Autres pages, même style : Notes, Planning (plans d’abord, formulaires repliés), Ressources, Carnets et un carnet, Révisions, École, Compte, Messages, « Inviter des élèves », et les rubriques Quiz, Télécharger et Annonces.
- Ne pas écrire « Bénin » dans les textes de l’interface.

**Aide aux appréciations (E6)**, sans migration ni IA (les notes ne partent pas chez un fournisseur) : `lib/classe/appreciations.ts` propose des phrases par règles.

**L’essentiel d’un cours** : `0054` (`carnet_guide`), `backend/app/routers/generation.py`, `components/carnet/guide-panel.tsx`. À l’ajout d’un cours, l’IA prépare en parallèle le guide (résumé, points clés, mots, questions à toucher) et les fiches et le quiz : deux utilisations du quota de l’élève. Le guide est enregistré, le rouvrir ne coûte rien. Lecture jusqu’à 40 000 caractères ; au-delà, des passages répartis du début à la fin, et l’élève en est averti. Un message « repli sur le modèle de secours » dans les journaux Render signale que Gemma a échoué. Pas encore essayé avec la vraie IA.

**Conversation avec le carnet** : `POST /carnets/{id}/demander` reçoit les 3 derniers échanges (`historique`) ; l’appareil les garde le temps de la page, rien n’est enregistré. Suites d’un appui (« Plus simple », « Un exemple », « Interroge-moi ») ; `interroge` signale que l’IA attend la réponse de l’élève. Chaque message compte pour une utilisation.

**Photo du cahier** : `POST /carnets/{id}/photos/lire` recopie une page avec Gemma 4 (`lire_photo`, sans modèle de secours pour les images) et rend un texte à relire ; ni la photo ni le texte ne sont enregistrés à cette étape. L’appareil réduit la photo à 1 600 px en JPEG et en retire les informations cachées (`lib/documents/photo.ts`). Jusqu’à 5 pages par cours (`components/carnet/photos-cours.tsx`), une utilisation d’IA par photo, puis le cours entre comme une source « Texte ». Pas de migration. Qualité sur une vraie écriture à vérifier.

**Photo du cours, côté professeur** : `POST /classes/{classe}/matieres/{matiere}/photos/lire`, même lecture et même écran que pour l’élève, dans « Partager un document ». Le texte relu devient un document de la classe, préparé par l’IA si le professeur le demande. Quota professeur : 20 utilisations par jour, partagées avec les quiz et la préparation des cours.

**Formules et mise en forme** : `lib/texte/riche.ts` lit le gras, les listes et les formules LaTeX ; `components/ui/texte-riche.tsx` les affiche, avec KaTeX chargé seulement quand une formule apparaît. La lecture à voix haute et les titres utilisent une version en signes simples (`lib/texte/formule.ts`). `ia.py` répare les barres obliques que le modèle oublie d’échapper dans son JSON.

**Ressources vers un carnet** : bouton « Ajouter à un carnet » sur la page Ressources (`components/carnet/ajouter-au-carnet.tsx`) et onglet « Ressources » dans « Ajouter une source » (`ressources-du-carnet.tsx`). La ressource entre comme un lien, avec sa description en note : le site externe n’est pas lu par l’IA. Les suggestions « Pour progresser » couvrent les matières notées, de la plus faible à la plus forte (quatre au plus), et plus seulement celles sous 10.

**Carte mentale** : `0057` (`carnet_carte`, une carte par source), `GET /carnets/{id}/cartes` et `POST /carnets/{id}/sources/{source}/carte` (une utilisation d’IA, rendue en cas d’échec). Affichée dans « L’essentiel », vue « Carte » (`components/carnet/carte-mentale.tsx`) : le sujet au centre et les branches des deux côtés sur grand écran, un arbre vertical sur téléphone. Les explications sont enregistrées avec la carte : les ouvrir ne consomme pas d’IA. Chaque notion peut porter une formule LaTeX (`formule`), dessinée en grand sous son titre ; une carte dessinée avant ce changement garde ses signes simples jusqu’à « Refaire la carte ».

**Planning proposé** : `GET /planning/proposition` calcule une semaine sans IA et sans rien écrire (`backend/app/services/planning.py` : travail à rendre avant son échéance, puis révisions, hors des cours et des séances déjà prévues ; le soir et le samedi matin si l’élève n’a indiqué aucun moment libre). `POST /planning` enregistre ce que l’élève garde, `POST /planning/{id}/etapes` fait écrire les étapes par Eureka (matières, durées et travail à faire seulement, jamais les notes). Écran : `components/dashboard/planning-propose.tsx`. Pas de migration.

**Protection des données.** L’inscription affiche un message « prototype, pas de vraies données », à retirer avant la première école réelle. Page publique `/confidentialite` (`lib/confidentialite.ts`, `components/accueil/page-confidentialite.tsx`), liée depuis l’accueil, l’inscription et « Mon compte ». Le nom et l’adresse du responsable viennent de `NEXT_PUBLIC_RESPONSABLE_DONNEES` et `NEXT_PUBLIC_CONTACT_DONNEES` (Vercel), jamais du code. L’inscription d’un élève exige « au moins 16 ans, ou accord d’un parent » (article 446 du Code du numérique), aussi avec Google depuis cette page. Registre et étapes avant de vraies données : `PROTECTION_DES_DONNEES.md`.

**Trimestres ou semestres pour l’élève sans école** : `0058` (`eleve.calendrier`, périodes d’office de l’année dans `trimestre`, fonction `choisir_calendrier`), `GET /trimestres` les prépare au premier passage, `PUT /trimestres/calendrier` change le découpage. Les notes de l’année changent de période seules et `note.trimestre_autre_id` permet de revenir sans perte. Moyenne de l’année (`lib/notes/periodes.ts`) : (T1 + T2 + T3) / 3 ou (S1 + 2 × S2) / 3, sur les périodes déjà notées ; le simulateur suit la même règle. L’élève relié à une école garde le calendrier de l’école. Les conseils et la maîtrise par matière restent sur la moyenne pondérée. Appliquer `0058` avant de déployer l’API.

**Langue anglaise (tous les espaces).** Accueil public, connexion, inscription, questions fréquentes, menu, espace élève, espace parents, espace professeur, espace direction et supervision existent en français et en anglais ; le bouton « English / Français » garde le choix sur l’appareil (cookie `langue`, un an). Le texte français reste dans le code, dans `t("…")` (`useT()` dans les composants, `traducteurServeur()` ou `traducteurDe(langue)` côté serveur) et sert de clé pour `lib/langue/en.ts` ; `lib/langue/en-motifs.ts` traduit les phrases composées par l’API et les noms de matières. Sans traduction, le français s’affiche ; `lib/langue/langue.test.ts` échoue si un texte écrit dans `t("…")` n’est pas traduit. Les pages publiques ont une version fixe sous `app/en`, servie à la même adresse par `middleware.ts`. Un composant qui utilise `useT()` doit commencer par `"use client"`. Restent en français : appréciations proposées, noms de périodes enregistrés, cours et réponses d’Eureka, bulletins officiels, exports. Le logo d’Eureka est une étincelle au-dessus d’un livre (`public/eureka.svg`, et `public/eureka-petit.svg` pour les petites tailles).

**Eureka, logo et questions fréquentes** : l’IA s’appelle Eureka dans toute l’interface et les messages de l’API ; chaque écran rappelle au besoin que c’est une IA. Personnages dessinés dans `components/ui/personnages.tsx`, logo dans `components/ui/logo.tsx` (même tracé que les icônes). Questions dans `components/accueil/questions.tsx`, sur l’accueil et sur `/questions` (page lue sans session, exclue du middleware). L’espace étudiant est seulement annoncé « À venir ».

**Application installable** : `app/manifest.ts` (départ sur `/login`, qui renvoie chaque rôle vers son espace ; ne plus changer `id`), icônes dans `public/icones/`, bouton « Installer l’application » dans le menu et dans « Mon compte » (`components/app/installer-app.tsx`). Sur iPhone, le bouton montre les deux gestes, car Safari n’autorise pas l’installation directe. `public/sw.js` ne garde que la page `hors-ligne.html` : aucune donnée d’élève n’est mise en cache. Ces fichiers sont lisibles sans session (`middleware.ts`).

**Écouter le cours** : le résumé, les points clés, les mots et les fiches sont lus par la voix française de l’appareil (`lib/audio/`, `components/carnet/lecteur-audio.tsx`). Ni IA, ni serveur, ni quota. Le bouton n’apparaît pas si l’appareil n’a pas de voix française.

**Conseils « Pour progresser »** : `GET /recommandations` calcule à chaque lecture 1 à 4 conseils pour tout élève, quel que soit son niveau : bilan, matière qui rapporte le plus, chute récente, matière faible, point fort. Cible à deux points au plus et note à viser. Rien n’est enregistré ni envoyé à l’IA ; `POST /recommandations/generer` et le seuil de 10/20 n’existent plus, la table `recommandation_ia` n’est plus utilisée. Les mentions plus bas décrivent l’ancienne version.

**Niveau de travail** (étape 1 de `GradeTrack_Evolve_Roadmap_IA_FR.md`) : `0059` (`carnet.niveau_travail`), `backend/app/services/niveau.py`, `GET` et `PUT /carnets/{id}/niveau`, `components/carnet/niveau-carnet.tsx`. Des règles choisissent bases, consolider ou approfondir d’après les notes et les quiz ; l’élève peut choisir lui-même. Les fiches, le quiz et l’entraînement suivent ce niveau. L’IA ne reçoit que son nom.

**Vrais exercices** (étape 2) : `0060` (`exercice`, privé, lié à la source, corrigé non modifiable, 30 par cours et 300 par élève), `backend/app/services/exercice.py`, `backend/app/routers/exercice.py`, `components/carnet/exercices-panel.tsx`. Une demande donne au plus deux exercices. L’IA les écrit, puis les résout sans voir ni indices ni corrigé. Les nombres sont comparés par des règles (`comparer`), le reste par un troisième appel court ; dans le doute, la question est écartée. Une création compte pour une demande du jour, même avec trois appels. La réponse de l’élève, écrite ou lue sur photo puis relue, est comparée au corrigé et n’est pas gardée : seul le bilan l’est. Même modèle pour écrire et vérifier : une erreur commune aux deux reste possible.

**Ressources et recherche** (étape 3) : `0061` (`rechercher_mes_cours` : tous les carnets de l’élève et les cours partagés non copiés), `backend/app/services/recherche.py` (fautes de frappe, classe, matière, classement, sans IA), `backend/app/data/themes.json` (78 thèmes, 156 liens vérifiés ; la répartition par classe est la nôtre, pas le programme officiel), `encyclopedies.py` (Vikidia, Wikipédia, Wikiversité, Wikilivres : recherche et texte des articles, jamais leur HTML), `recherche_ia.py` (l’IA choisit les mots puis des numéros de pages réelles, jamais une adresse ; une demande du quota, rendue si rien n’est trouvé). Écrans : `components/dashboard/recherche-globale.tsx`, `components/ui/lecteur-lien.tsx` (article ou cadre ; liste des sites dans `lib/ressources/lecture.ts`). PDF : `ressembleAuCours` compare le fichier choisi au texte du cours avant de le garder.

**Planning intelligent** (étape 4) : `0062` (`examen_eleve` privé, 40 au plus ; `seance_etude.lien`, page interne seulement ; `completer_lien_carnet`). `backend/app/services/planning.py`, sans IA : trois rythmes, jamais deux sciences de suite (un devoir à rendre passe avant la règle), examens proches prioritaires et placés avant leur jour, séances et devoirs dont la date est passée replacés (l’ancienne séance est annulée à la validation), semaine allégée sous un tiers de séances faites, une révision de plus si tout est fait. `backend/app/routers/examen.py`, `components/dashboard/mes-examens.tsx` (décompte ; rappels par un fichier `.ics` ouvert dans le calendrier du téléphone, pas de notification GradeTrack). Le rythme est gardé sur l’appareil. **Liens** : le texte des articles de Vikidia, Wikipédia, Wikiversité et Wikilivres est lu et rangé dans le carnet ; tout autre site reste non lu. La recherche d’Eureka trie sur le vrai début des articles.

**Exercices de classe en trois niveaux** (étape 5, première moitié) : `0063` (`exercice_classe`, `exercice_classe_bilan` ; accès par fonctions seulement). `backend/app/services/exercice_niveaux.py` écrit la même situation pour les trois niveaux en une demande du quota du professeur, puis refait chaque question à l’aveugle ; un résultat non retrouvé est gardé mais signalé au professeur, jamais à l’élève. `components/school/exercices-classe-panel.tsx` : envoi possible seulement quand les trois niveaux ont été ouverts et sont complets ; un exercice envoyé ne change plus. `components/school/mes-exercices.tsx` : niveau conseillé par `services/niveau.py` à partir des notes de la matière (sans IA), choix libre, bilan « Réussi » ou « À refaire » vu par le professeur, jamais compté dans la moyenne. Limites : pas de correction par photo pour ces exercices, pas de ligne dans le fil de nouveautés, pas d’affichage chez les parents.

**Leçon pas à pas** : `0067` (`carnet_lecon`, une par source). `backend/app/services/lecon.py` : l’IA découpe un cours en 6 à 8 étapes (idée, exemple, question), selon le niveau de l’élève et la langue de la matière, puis répond à l’aveugle ; une étape non retrouvée est écartée, et il en faut au moins 3. Une préparation compte pour une demande ; refaire la leçon ne coûte rien. Écran : `components/carnet/lecon-panel.tsx`, vue « Pas à pas » de L’essentiel, avec `pas-a-pas.tsx`.

**Matières de langue** : `backend/app/services/langue_vivante.py`. En anglais (et LV2), « Consolider » et « Approfondir » sont entièrement dans la langue étudiée ; « Revoir les bases » garde des consignes en français. Quiz et rattrapage : questions et choix dans la langue, explications en français. Qualité réelle à vérifier avec un vrai cours.

**Limite de requêtes et plan de l’API** : `backend/app/core/limite.py`, en mémoire et par compte vérifié (150 demandes d’avance, puis 180 par minute ; 20 et 20 pour les routes marquées `ActionLourde` : fichiers, articles, codes de classe). Pas par adresse IP : une classe partage la même, et ces en-têtes ne sont pas fiables sur Render. Les jetons que seul Supabase Auth peut trancher ont une limite commune. Réponse 429 avec `Retry-After`. `/docs`, `/redoc` et `/openapi.json` répondent 404, sauf avec `DOCS_API=1` en local ; `/health` donne le début du commit en ligne, à lire pour savoir si Render est à jour. Un essai de charge avec un seul compte atteindra la limite. Un test échoue si une route n’exige pas de compte.

**Protections du navigateur** : `next.config.mjs` envoie sur toutes les adresses `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` et COOP. `middleware.ts` pose la Content-Security-Policy de `lib/securite/politique.ts` : code à usage unique sur les pages connectées, règle plus souple (`unsafe-inline`, scripts du site seulement) sur les pages publiques préparées d’avance. À savoir : une page connectée ne doit pas devenir statique, sinon ses scripts seraient refusés ; un nouveau service appelé par le navigateur s’ajoute dans `connect-src` ; ne pas utiliser `next/dynamic` (son préchargement est refusé), mais `lazy`. Limites : pas de Trusted Types ni de collecte des refus.

**Entraide de la classe** : `0069` (`entraide_message`, `entraide_signalement`, sans politique RLS), `backend/app/routers/entraide.py`, `components/school/entraide.tsx` (page `/ecole/entraide` de l’élève, onglet « Entraide » du professeur et de la direction), `entraide-accueil.tsx`. L’élève pose une question dans une matière de sa classe ; ses camarades et les adultes de la classe répondent. L’auteur marque ce qui l’a aidé, le professeur de la matière confirme. Ni message privé, ni photo, ni anonymat ; les parents ne lisent pas. Un message signalé est caché aux élèves aussitôt, jusqu’à ce qu’un adulte de la classe le garde ou le retire ; nul ne décide pour son propre message. Par jour : 5 questions, 30 réponses, 5 signalements. 60 questions affichées au plus. Pas encore fait : partage de fiches, défi de la semaine, groupes de révision.

**Double vérification** : reportée avant la première vraie école (supervision d’abord, direction ensuite, avec une récupération en cas de téléphone perdu).

**Bilan de l’élève** : `0068`. `bilan_eleve(eleve, classe)` rassemble les faits : sans classe pour le parent lié, avec une classe pour la direction et ses professeurs, qui ne voient ni les notes personnelles ni les cases cochées. `backend/app/services/bilan.py` applique les règles, sans IA : progrès ou baisse à partir de 2 points d’écart entre les deux dernières notes et les précédentes, corrigé par la classe ; trois gestes au plus, toujours au moins un. L’API renvoie des codes, `components/suivi/bilan-blocs.tsx` écrit les phrases. Écrans : `bilan-enfant.tsx` (page du parent) et `components/school/bouton-bilan.tsx` (élèves à surveiller, classement, imprimable sans la partie « À faire à l’école »). Sport, arts et conduite (`backend/app/services/nature_matiere.py`) ont leurs propres gestes : jamais de leçon, de quiz ni de rattrapage. Les matières à leçons passent d’abord. Les conseils de l’élève les écartent ; le planning ne propose le sport ou les arts qu’avant une épreuve ou avec des fiches, et jamais la conduite.

**Travail signalé à l’élève** : `0066`. `mes_travaux_a_faire()` (exercices, quiz et rattrapages pas encore faits, 60 jours) alimente `components/school/a-faire.tsx` : bloc en haut de l’accueil et pastille du menu. `fil_nouveautes()` ajoute exercices et rattrapages au fil ; `mes_nouveautes()` reste pour l’ancienne API et peut être retirée plus tard. Côté professeur, `destinataires.tsx` nomme la classe et le nombre d’élèves avant l’envoi, et un brouillon dit que les élèves ne le voient pas.

**Séance de rattrapage** (étape 5, seconde moitié) : `0065` (`rattrapage_classe`, une par quiz envoyé ; `rattrapage_copie`). `backend/app/services/rattrapage.py` : des règles prennent au plus 5 questions sous 75 % de réussite, les pires d’abord ; l’IA écrit un rappel, un exemple et une nouvelle question, puis y répond à l’aveugle ; un désaccord est signalé au professeur seulement. Elle reçoit le texte des questions, jamais un nom ni un nombre d’élèves. `components/school/rattrapage-panel.tsx` (sous les résultats du quiz) et `mes-rattrapages.tsx` : l’élève ne reçoit que les étapes des questions qu’il a ratées, après avoir rendu le quiz. `components/school/pas-a-pas.tsx` (idée, exemple, question corrigée tout de suite, premier essai retenu) est réutilisable pour la future leçon pas à pas.

**Cours partagés** : `0056` (`cours_classe`, `cours_recupere`), `backend/app/routers/cours_classe.py`, `components/school/cours-classe-panel.tsx`, `components/carnet/cours-prets.tsx`. Le professeur partage un texte de cours (ou le texte d’un PDF, fichier non gardé) ; l’IA prépare une seule fois le résumé, les fiches et le quiz (une utilisation de son quota de 10 par jour). Il relit, corrige, envoie. L’élève copie le tout dans son carnet d’un appui, sans IA ni quota.

**Prénom et nom** : `0055` remet « NOM Prénom » dans l’ordre quand le nom est en capitales (inscription Google et comptes existants) ; sinon chacun corrige dans « Mon compte » (`components/compte/mon-nom.tsx`).

**Lire le PDF d’un carnet** : `components/carnet/lecteur-pdf.tsx`, `lib/documents/`. Le fichier reste dans le navigateur de l’appareil (IndexedDB), jamais sur le serveur, qui n’a que le texte (choix de l’utilisateur, pour ne rien stocker sur l’offre gratuite). Sur un autre appareil, ou si le navigateur l’a effacé, l’élève choisit de nouveau le fichier. Affichage par PDF.js (`pdfjs-dist`, Apache 2.0), chargé seulement à l’ouverture. Les professeurs partagent toujours un lien ou un texte, pas un fichier.
- Par matière : niveau (mêmes bornes que `appreciation_auto`), évolution depuis la période précédente (1,5 point), composition comparée aux devoirs (3 points), notes irrégulières (6 points). Un zéro peut être une absence : aucune comparaison. Phrases à part pour la conduite. Jamais d’accord avec l’élève, dont le genre est inconnu.
- Conseil : niveau, évolution, points forts, matières à renforcer.
- `bulletins-panel.tsx` : « Proposer pour N élèves » prépare, sans rien enregistrer ; le professeur garde, corrige, change ou retire. Une moyenne provisoire n’est pas préparée d’office.

**Reste à faire** :
1. Lenteur des pages : corrections écrites et testées (contrôle local du jeton, connexions gardées ouvertes vers Supabase, fonctions Vercel à Francfort, lectures simultanées partagées, écrans d’attente, réveil de l’API dès la page de connexion). Sur `main` (`505cb82`) ; Render déployé. Mesuré en ligne le 24 décembre 2026 : API réveillée environ 0,65 s, premier réveil 5,5 s, accueil 0,65 à 1,3 s, connexion 0,6 à 1,2 s. Facultatif : `supabase/ops/garder_api_eveillee.sql` empêche l’API gratuite de s’endormir en journée ; ce script n’a pas été testé.
2. Lancer le test de charge contre l’API déployée (le compte de test attend l’exécution de `scripts/charge/compte_charge.local.sql`) et dimensionner l’hébergement du pilote.
3. Nettoyage des comptes de test en ligne, par « Mon compte ».
4. Professeur et parent : suites possibles (alertes au parent, commentaires du professeur, export des moyennes).
5. AI-7 (pilote réel) : exige de quitter l’hébergement gratuit et les données synthétiques, et un vrai consentement.

## Mise à jour — invitations Parent, garde-fou de conversion et Google OAuth

- L’utilisateur confirme l’exécution distante de `0015` à `0019`. Ne pas rejouer ni modifier `0019`; l’état complet du schéma distant n’est pas audité.
- `0020_phase8_demande_lien_parent.sql` est préparée localement et reste à appliquer. Elle ajoute les invitations persistantes, la réclamation après connexion Google vérifiée, et conserve l’étape de consentement explicite de l’élève.
- Le compte Élève candidat à la conversion n’est converti que si son profil est vierge : aucune note, aucun trimestre personnel ou de sa classe et aucune liaison établissement. Sinon l’API refuse la conversion (HTTP 409) et demande une adresse e-mail distincte. Les données existantes ne sont pas supprimées.
- Le rôle est désormais lu depuis `public.utilisateur` avant la claim du JWT afin qu’une conversion soit immédiatement prise en compte sans attendre le renouvellement du jeton.
- Audit RLS statique Phase 8 : la lecture directe des notes dépend d’un lien Parent actif. L’audit a relevé une policy historique permettant la suppression directe des liens Parent; `0020` supprime les policies d’écriture directe pour réserver ces opérations aux RPC ciblées. Les pgTAP vérifient les lectures avant/après consentement et révocation, l’auto-activation et la conservation de l’historique.
- Le login/signup proposent Google via `/auth/google` et `/auth/callback`. Pour la bêta, configurer le fournisseur Google dans Supabase, `NEXT_PUBLIC_SITE_URL`, le callback Google `https://<project-ref>.supabase.co/auth/v1/callback` et les Redirect URLs Supabase vers `/auth/callback`.
- Vérifications locales complètes : 62 tests Vitest, 111 tests pytest, typecheck et build réussis. Tests pgTAP à exécuter sur staging : `supabase/tests/phase8_parent_consentement_test.sql` et `supabase/tests/phase8_parent_conversion_test.sql`. Pas de compte réel ni de migration distante exécutés; Docker local n’est pas disponible.
- Préparation d’hébergement sans déploiement : `render.yaml` configure l’API FastAPI de prévisualisation gratuite, en région Frankfurt, avec vérification `/health`, déploiement automatique désactivé et valeurs Supabase/CORS saisies hors dépôt. `backend/.python-version` fixe la branche Python 3.13. Vercel détecte Next.js automatiquement; configurer ses quatre variables publiques (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`) dans le tableau de bord et autoriser uniquement l’origine Vercel exacte dans `CORS_ORIGINES`.
- L’utilisateur a choisi la pré-bêta gratuite avec **données synthétiques uniquement**. Ne pas utiliser Vercel Hobby/Render Free pour de vraies données d’élèves : Vercel Hobby est non commercial/personnel et ses conditions autorisent l’usage du contenu pour l’entraînement de modèles; Render déconseille les instances gratuites pour la production et les met en veille après 15 minutes sans trafic. Aucun déploiement ni compte fournisseur n’a été créé.
- Références officielles : [conditions Vercel, section « Your Content »](https://vercel.com/legal/terms#your-content) et [limitations Render Free](https://render.com/docs/free).
- **Étapes restantes** : appliquer `0020` en staging et exécuter les deux suites pgTAP; déployer ensuite la pré-bêta synthétique si ces tests passent; mesurer la charge quand la cible et le nombre d’utilisateurs simultanés seront déterminés. Aucune mesure de charge n’est revendiquée à ce stade.

**Reprise précédente : 15 décembre 2026 (Finalisation Phase 7 & Modernisation Frontend)**

- **Frontend moderne (commit `0eb2568`)** : Refonte complète en Workspace Moderne Contrasté (`WorkspaceShell`, `CommandPalette`, cockpit élève avec simulateur « Et si… », drill-down matière, gestionnaire de notes, agenda hebdo, auth split-screen).
- **Backend TLS/CORS (commit `364bee0`)** : `backend/app/db/rest_client.py` utilise le magasin de certificats système (`ssl.create_default_context()`) et mappe `httpx.HTTPError` vers `UpstreamError`.
- **Phase 7 complétée localement (Espace Professeur, Référentiels, Notes officielles, EDT officiel, Provenance & Realtime)** :
  - Migration locale `supabase/migrations/0017_phase7_professeur_referentiels_notes.sql` + test pgTAP `supabase/tests/phase7_professeur_notes_test.sql` (non appliqués en production — à exécuter manuellement par l'utilisateur après vérification de `0015_fix_liaison_rls_recursion.sql` et validation pgTAP hors production).
  - Backend FastAPI : endpoints classes/élèves/professeurs/maquette/trimestres/emploi du temps/notes officielles dans `classe.py`, provenance dans `note.py`, trimestres de classes actives dans `trimestre.py`.
  - Frontend : `ProfessorWorkspace` sur `/classe` et `/administration`, badges de provenance `Officielle` / `Personnelle` dans `ListeNotes.tsx`, affichage lecture seule de l'emploi du temps officiel et alerte de conflits horaires dans `PlanificationPanel`, et `SchoolRealtimeListener` dans `WorkspaceShell`.
- **Prochaine étape roadmap** : Application manuelle de `0015` (si manquante) + `0017` et tests pgTAP en base de test, puis **Phase 8** (espace Parent `/suivi`, audit RLS rôle par rôle, tests de charge et hébergement).

**Dernière reprise locale : 5 décembre 2026**

- Le mode scolaire est désormais défendu à deux niveaux : l’interface masque la saisie historique manuelle et les routes FastAPI refusent création, modification et suppression avec une liaison active non expirée.
- Les tests de la reprise atteignent 50 tests frontend et 91 tests backend ; le build Next.js passe.
- Le travail distant Supabase reste explicitement hors périmètre : aucune migration, donnée réelle ou test pgTAP de production n’a été appliqué.
- Diagnostic navigateur ultérieur : `GET /classes/liaisons` échoue avec PostgreSQL `42P17` (« infinite recursion detected in policy for relation liaison_eleve_etablissement »). La policy de liaison consulte les inscriptions alors que la policy d’inscription consulte les liaisons. Une migration corrective locale `0015_fix_liaison_rls_recursion.sql` remplace cette lecture imbriquée par `can_manage_school_link()` en `SECURITY DEFINER`. Appliquer et tester d’abord dans une base Supabase de test ; aucune application distante n’a été faite.
- Reprise admin : inscription avec intention admin sans élévation de rôle via les métadonnées publiques, onboarding pour créer une école ou demander à rejoindre une école existante, approbation par un admin existant, et prise en charge de plusieurs admins. Les données d’élèves restent protégées par leur acceptation explicite d’une invitation.
- L’utilisateur indique avoir appliqué 0016 sur Supabase. L’état distant n’a pas été vérifié ici et le test pgTAP couvrant les tables d’onboarding reste à exécuter dans une base de test.
- État de validation actuel après ces changements : 53 tests Vitest, 98 tests pytest, `npm.cmd run typecheck` et `npm.cmd run build` passent. La base Supabase/pgTAP reste à valider séparément.

**État observé le 15 novembre 2026**
**Objet :** situer le projet par rapport à la roadmap unifiée, définir l’étape suivante et permettre à Cline, Antigravity ou un agent VS Code de reprendre des tâches courtes sans perdre le cap.

## Mise à jour du 15 novembre 2026 — interface de consentement scolaire

- L'utilisateur rapporte avoir exécuté manuellement les migrations 0012 et 0013 dans Supabase ; leur état distant n'a pas été vérifié indépendamment. Ne pas les rejouer et ne pas utiliser `db push` tant que le ledger n'est pas réconcilié.
- Les routes backend d'invitation sont raccordées à `/ecole` : l'élève peut consulter le nom de l'établissement/de la classe et accepter ; le professeur ou l'admin autorisé peut choisir une classe gérée, créer ou annuler une invitation. L'endpoint backend de révocation existe, mais son interface de gestion des liaisons actives reste à faire.
- La migration 0014 ajoute deux RPC `SECURITY DEFINER` strictement bornées pour ne retourner que les invitations adressées à l'e-mail vérifié ou celles des classes gérées, ainsi que les classes effectivement gérables. Elle est préparée localement et n'a pas été appliquée ; son exécution manuelle est requise avant d'utiliser ces listes.
- Validation locale : 21 tests backend ciblés et 7 tests UI passent ; `npm.cmd run typecheck` et `git diff --check` passent. Le test pgTAP `mode_scolaire_rls_test.sql` contient 20 assertions mais n'a pas été exécuté.
- Next.js répond 200 sur `http://127.0.0.1:3000`, FastAPI `/health` répond 200 sur le port 8000. Le navigateur sans session est redirigé vers `/login` ; aucun compte ni invitation réelle n'a été testé.

## Mise à jour — migrations vérifiées, fetch et suppression de note

- L'utilisateur a relancé les migrations 0010/0011 et a vu des erreurs « already exists ». Les pages réelles confirment maintenant que les migrations sont présentes : Planification charge son état vide ; Ressources affiche les deux ressources et les tags. Ne pas rejouer ces migrations ponctuelles. Les tests pgTAP n'ont toutefois pas été exécutés.
- La Phase 6 est livrée : catalogue avec tags, recherche/filtres, feedback utile/pas utile, API FastAPI, navigation et tests.
- Le test UI du feedback a été corrigé pour cibler le message « Merci pour votre avis. » plutôt qu'une région `status` ambiguë. Après le raccordement de la suppression de note, la suite frontend complète passe (42 tests), la suite backend complète passe (72 tests) et `npm.cmd run typecheck` passe.
- Le « fetch » des notes échouait parce que FastAPI n'était pas démarré sur le port 8000 ; aucun refus CORS n'a été démontré. Les erreurs réseau affichent maintenant l'URL et des pistes backend/CORS, l'état vide trompeur est supprimé après échec et une relance est proposée.
- FastAPI a été démarré depuis la racine du dépôt avec une commande à chemins relatifs : `/health` répond 200 et `/dashboard/notes` affiche de nouveau les menus et notes existantes. Le serveur peut s'arrêter à la fermeture de la session ; relancer avec la commande du handoff.
- `/dashboard/ressources` affiche les deux ressources initiales, tags compris ; `/dashboard/planification` charge les créneaux et plans vides. Ces vérifications prouvent que les colonnes/tables utilisées par les migrations 0010 et 0011 sont accessibles au compte courant.
- La page Notes offre maintenant une suppression explicite par ligne, protégée par une confirmation native. Le bouton Annuler a été testé dans le navigateur ; aucune note de production n'a été supprimée.
- Le formulaire de note ne rend plus obligatoire le champ « Nom de la période » lorsque son panneau est masqué. Le test de régression couvre l'enregistrement d'une note sans période nouvelle et la validation requise à l'ouverture du panneau : 9 tests du formulaire passent et le typecheck passe. Aucune note réelle n'a été soumise pendant cette correction.
- Décision Phase 7 précisée : en mode autonome, l'élève définit ses matières, types d'évaluation et périodes, puis saisit ses notes. Dès qu'une liaison est active, les référentiels de classe et notes officielles sont définis/chargés par les administrateurs et professeurs autorisés ; la saisie de notes par l'élève est désactivée, il suit sa progression et crée des plans d'étude. Ses notes personnelles antérieures restent conservées et distinctes. Chaque liaison doit être acceptée dans GradeTrack depuis un compte avec l'adresse e-mail invitée et vérifiée. Plusieurs établissements peuvent être liés avec des données/référentiels cloisonnés. L'emploi du temps officiel est prioritaire et non modifiable par l'élève. À la révocation, couper les accès futurs et conserver l'historique avec sa provenance. La migration 0003 reste un garde-fou contre l'auto-affectation.

## Mise a jour du 14 novembre 2026

- L'utilisateur confirme avoir execute manuellement la migration 0009 dans Supabase. L'historique distant et les policies/grants effectifs n'ont pas ete verifies ; ne pas reappliquer cette migration ni lancer `db push` avant reconciliation de l'historique.
- Le panneau de recommandations est maintenant integre au dashboard eleve : chargement via `GET /recommandations`, generation via `POST /recommandations/generer`, etats chargement/vide/erreur et rechargement apres generation. Les tests cibles passent (11/11) et le typecheck frontend passe.
- Le dashboard authentifie a ete verifie dans le navigateur : affichage de l'etat vide et retour sans nouvelle recommandation apres generation, car les moyennes observees (14/20 et 16/20) sont au-dessus du seuil de 10/20.
- La navigation eleve comporte maintenant des liens visibles entre « Ma progression » et « Mes notes », avec `aria-current="page"` pour signaler la page active. Le test cible passe.
- La saisie et la persistance d'une note, ainsi que la creation d'une periode personnelle, ont ete verifiees dans le navigateur. Les migrations 0006 a 0008 ont ete appliquees a Supabase avec l'accord de l'utilisateur ; celui-ci avait indique avoir execute 0005.
- La phase 3.4 a ete verifiee avec des notes reelles connues : moyenne ponderee 15/20, moyennes par matiere 14 et 16, deux points d'evolution.
- La phase 3.5 est implementee : export CSV des notes chargees avec les filtres actifs et impression au format PDF via le navigateur.
- Tests de la liste et de l'export : 9/9 passent, avec protection contre l'injection de formules CSV ; `npm.cmd run typecheck` passe ; tests backend `test_note.py` : 22/22 passent, incluant la separation des donnees entre eleves.
- Apres l'ajout de l'API Phase 4, la suite complete `backend/tests` passe : 57 tests ; un avertissement preexistant de deprecation Starlette/httpx est affiche.
- Au dernier controle, Next.js repond sur le port 3000, FastAPI `/health` sur le port 8000 repond 200 et le navigateur authentifie affiche `/dashboard/notes`. Le dialogue d'impression et l'enregistrement effectif d'un PDF ne sont pas encore testes manuellement.
- Phase 4 : décision reçue pour une génération déterministe via l'API authentifiée, sans fournisseur externe ni clé privilégiée, avec lecture réservée à l'élève concerné et à l'admin système. L'API et la migration locale 0009 sont préparées ; Supabase production n'a pas été modifié.
- La roadmap unifiee `.docx` citee dans les sources n'est pas presente dans le workspace ; le perimetre disponible est le resume de phase 4 (statistiques, recommandations, persistance et erreurs).

## 1. Conclusion rapide

Les phases **3.3 (saisie, liste et persistance), 3.4 (tableau de bord) et 3.5 (exports)** sont implementees et validees selon les preuves consignees ci-dessous. Le parcours de notes est accessible depuis `/dashboard/notes`, et le tableau de bord est alimente par les donnees reelles.

La décision d'accès de phase 4 est prise : seuls l'élève concerné et l'admin système peuvent lire les recommandations ; l'API authentifiée les génère de façon déterministe à partir des notes de l'élève courant. L'utilisateur confirme que 0009 a ete appliquee manuellement a Supabase ; son historique distant et ses policies/grants effectifs restent a verifier. Cette phase originale reste distincte du Notebook AI-1 à AI-7.

## 2. Verification observee dans cette reprise

| Élément | Observation du 14 nov. 2026 | Ce que cela permet de conclure |
|---|---|---|
| Saisie et liste 3.3 | Le formulaire et la liste sont disponibles sur `/dashboard/notes`. La periode personnelle « semestre » est visible apres rechargement ; les notes existantes persistent. | La creation et la lecture de donnees académiques personnelles fonctionnent dans le parcours manuel deja valide. |
| Tableau de bord 3.4 | Deux notes reelles de deux matieres ont donne une moyenne ponderee de 15/20, des moyennes matiere de 14 et 16, et deux points d'evolution. | Les calculs et la visualisation utilisent les notes reelles, pas des valeurs fictives. |
| Export CSV 3.5 | Les tests du composant activent le filtre de periode et verifient que le fichier Blob ne contient que les notes retournees pour ce filtre. Les tests de format couvrent les colonnes, l'echappement, la neutralisation des formules, les dates, les commentaires et le BOM UTF-8. | L'export respecte les donnees deja chargees par l'API authentifiee et les filtres actifs. |
| Export PDF 3.5 | Le bouton declenche `window.print()` ; la feuille d'impression limite le document a la table des notes et inclut les coefficients/commentaires. | L'utilisateur peut utiliser « Enregistrer au format PDF » dans la boite d'impression du navigateur. Le dialogue et le fichier final ne sont pas valides manuellement. |
| Confidentialite notes | `pytest backend/tests/test_note.py -q` : 22 tests passent, dont la lecture interdite d'une note appartenant a un autre eleve. | L'export client ne cree pas de nouvel endpoint : il utilise le meme `/notes` avec jeton et controles backend/RLS existants. |
| API recommandations Phase 4 | Suite backend complète : 57 tests passent, dont les tests de génération, idempotence séquentielle, authentification, droits élève/admin et refus parent/personnel. L'utilisateur confirme l'application manuelle de 0009. | Le calcul utilise les notes de l'élève résolu depuis le JWT ; la génération ne reçoit pas d'identifiant d'élève du client. Test SQL non exécuté ; historique distant et policies/grants effectifs non vérifiés. |
| Interface recommandations Phase 4 | 11 tests cibles passent : appels authentifiés GET/POST, chargement, vide, erreurs, génération et relecture. Le dashboard authentifie affiche l'état vide et la génération retourne 0 conseil avec les moyennes réelles au-dessus de 10/20. | Les recommandations persistées sont relues après génération, car le POST renvoie uniquement les lignes nouvellement créées. |
| Tests frontend | Suite complete : 42 tests passent ; `npm.cmd run typecheck` passe. | Le build complet n'a pas ete relance. |
| Services | Next.js repond 200 sur `http://localhost:3000` ; FastAPI `/health` repond 200 sur le port 8000. Notes, planification et catalogue de ressources se chargent dans le navigateur. | Les chemins API utilisés par ces pages fonctionnent pour le compte courant. |
| Migrations | L'utilisateur indique avoir execute 0005 ; 0006 a 0008 ont ete appliquees avec son accord ; il confirme avoir execute 0009 manuellement. 0010 et 0011 sont verifiees par les pages qui interrogent leurs tables/colonnes. | L'historique distant et les policies/grants de 0009 ne sont pas verifies ici ; les tests pgTAP 0010/0011 ne sont pas executes. Ne pas rejouer les migrations existantes. |

Ne jamais imprimer les valeurs de `.env.local` ; ce fichier reste ignore par Git. Utiliser la racine du depot ouverte dans le workspace au lieu d'un chemin absolu lie au profil d'une machine.

## 3. Position par rapport à la roadmap unifiée

Les statuts ci-dessous distinguent le handover historique des observations locales récentes. « Rapporté » signifie que le document de reprise le dit ; cela ne signifie pas que les dépôts ou tests ont été réexaminés aujourd’hui.

| Jalon | État | Base et prochaine preuve requise |
|---|---|---|
| Phase 1 — schéma, tables et RLS initiales | Terminée selon le handover | Le handover décrit la migration initiale comme complète. Le SQL n’a pas été réaudité dans cette mise à jour. |
| Phase 2 — fondations, Supabase Auth, rôles et middleware | Terminée selon le handover ; une inscription et une connexion réussissent maintenant dans le navigateur VS Code | Vérifier que les lignes de profil et d’élève sont provisionnées correctement, que le rôle est bon et que le comportement reste valide avec la confirmation d’adresse configurée. La correction durable du provisionnement n’est pas confirmée ici. |
| Phase 3.1 — lecture Classe/Matière | Terminée et validée selon le handover | Garder les règles de possession : Matière est un référentiel partagé ; Classe appartient à l’établissement ; l’élève a un accès en lecture seule. |
| Phase 3.2 — notes/trimestres côté backend | Terminée ; 36/36 tests pytest rapportés historiquement ; `test_note.py` relancé ici (22/22) | Le trimestre peut rester nul pour l’élève B2C autonome sans classe. Ne pas rendre cette valeur obligatoire. La suite backend complète n’a pas été relancée. |
| Phase 3.3 — saisie et liste des notes | Implementee et validee manuellement | Creation, apparition dans la liste et persistance apres rechargement ont ete verifiees ; les matieres, periodes et types d'evaluation personnalisables sont disponibles. |
| Phase 3.4 — visualisation du tableau de bord | Implementee et validee sur des notes reelles connues | Moyenne ponderee 15/20, moyennes par matiere 14 et 16, evolution sur deux points. |
| Phase 3.5 — export CSV/PDF | Implemente ; tests cibles passes (9/9) | CSV filtre par matiere/periode avec colonnes controlees et protection formule ; PDF via impression navigateur. Les tests backend confirment l'interdiction de lire la note d'un autre eleve (22/22). |
| Extension après stabilisation de 3.3–3.5 — modèle académique configurable | À cadrer, sans bloquer la stabilisation actuelle | Permettre le choix du calendrier (trimestre, semestre ou période personnalisée), la personnalisation des matières et des types d’évaluation (dont examen blanc), puis prévoir un parcours supérieur avec UE, ECUE et crédits. Définir les règles de calcul, les rôles autorisés à personnaliser et l’impact sur les moyennes avant toute migration de schéma. |
| Phase 4 — IA légère originale (stats, recommandation, persistance, erreurs) | Backend et UI raccordes ; application de 0009 rapportee par l'utilisateur | Lecture élève concerné/admin ; génération déterministe et insertion limitée à l'élève courant. L'historique distant, les policies/grants effectifs et le test SQL restent à vérifier sans cibler la production. |
| Phase 5 — disponibilité et plans d’étude | Code et migration 0010 vérifiés sur Supabase via la page élève | Créneaux hebdomadaires/ponctuels, plans et séances ; la page charge son état vide sans erreur. Les contraintes API/trigger protègent les créations. Le test pgTAP est préparé mais non exécuté. |
| Phase 6 — ressources extrascolaires | Code et migration 0011 vérifiés sur Supabase via le catalogue | Deux ressources et leurs tags sont affichés ; feedback élève disponible. Tests ressources inclus dans les suites (5 backend, 4 UI) ; pgTAP non exécuté. |
| Phase 7 — établissement, professeur, liaison et temps réel | Code livré; l’utilisateur confirme l’exécution de `0015` à `0017` | Les validations pgTAP de Phase 7 restent à exécuter sur un projet de test/staging. |
| Phase 8 — parents, audit RLS, charge et migration d’hébergement | Parents, consentement, déploiement Vercel/Render, CI et audit RLS automatisé livrés (mise à jour du 22 décembre 2026) | Livrés aussi : suppression de compte (`0034`), audit RLS en ligne et correction des écarts trouvés (`0032`, `0033`). Restent : tests de charge et nettoyage des comptes de test. Pré-bêta gratuite limitée aux données synthétiques. |
| AI-0 — cadrage produit et architecture IA | Fait | Programme béninois collège/lycée, budget 0 €, Cloudflare Workers AI (Gemini écarté pour des mineurs), envoi limité au texte du cours et à la question. |
| AI-1 et AI-2 — Notebook, ingestion, recherche et questions citées | Livrés (`0028`, `0030`) | Sources texte/lien/PDF, recherche plein texte, « Demander à mon cours » avec citations. |
| AI-3 — génération et diagnostic | Livré | Fiches et quiz générés par l’IA ; questions ratées transformées en fiches ; points faibles avec passage à relire. |
| AI-4 — tutorat adaptatif | Livré (sans migration) | Explication d’une erreur de quiz depuis le cours, avec citations ; entraînement ciblé de 5 questions sur les erreurs et les points faibles. |
| AI-5 — maîtrise par matière | Livré (`0031`) | Objectif de moyenne et note nécessaire au prochain devoir, fiches maîtrisées et à réviser. |
| AI-6 — intégration au tableau de bord | Livré | Fiches à réviser du jour et maîtrise par matière sur le tableau de bord. |
| AI-7 — pilote réel | Plus tard | Exige un hébergement adapté aux vraies données d’élèves et un consentement réel. |

### Dette et risques à ne pas perdre de vue

- **TypeScript / build :** `npm.cmd run typecheck` et `npm.cmd run build` passent après la première tranche Phase 8.
- **Provisionnement Supabase :** le handover historique a decrit des chemins d'inscription a revoir. Les parcours existants sont utilisables, mais aucun audit exhaustif de tous les modes de confirmation ou roles n'a ete refait ici. Ne pas relancer de suppression ou de modification SQL en production pour tester.
- **Accès et confidentialité :** toute donnée de note, de plan, de recommandation et tout document de cours doit rester attaché au bon élève et protégé par RLS. Avant d’ajouter le Notebook, lire les migrations SQL réelles et vérifier les politiques ; ne pas déduire un champ d’accès à partir du nom d’une table.
- **Phase 5 / Supabase :** la page confirme que les objets 0010 sont présents et lisibles par le compte courant ; le test `supabase/tests/planification_test.sql` n'a pas été exécuté. Les séances utilisent des dates calendaires et heures murales locales, sans conversion en instant UTC. Ne pas rejouer 0010.
- **Référentiel Matière :** l'utilisateur indique avoir applique `0005_seed_catalogue_matieres.sql`. Les migrations 0006 a 0008 ajoutent les matieres/periodes personnelles et les types libres ; elles ont ete appliquees avec son accord. Toute nouvelle migration doit respecter la possession et les regles de calcul.
- **Vérification :** distinguer le code, les tests automatises et le controle navigateur. Pour 3.5, le CSV est teste dans Vitest ; l'impression PDF est testee par l'appel a `window.print()`, mais le dialogue et le fichier final restent a essayer sur le navigateur cible.
- **Capacité et budget :** le contexte fourni décrit une machine limitée (4 Go de RAM, HDD) et un budget nul. Limiter les tâches aux fichiers nécessaires ; préférer les tests ciblés et un modèle cloud gratuit vérifié au moment de l’usage. Ne pas miser sur un modèle local lourd.
- **Calendrier concours :** les dates et critères de la compétition présents dans les sources sont un instantané de préparation. Revalider le règlement officiel, l’éligibilité, les pièces demandées et les dates avant de planifier la soumission.

## 4. Prochaine étape concrète

Voir « Reste à faire » dans la mise à jour du 22 décembre 2026, en tête de ce document. Les étapes de cette section antérieures à décembre (staging `0020`, Google OAuth, création Vercel/Render) sont faites.

Ne jamais lancer `supabase db push` : l’historique des migrations distantes n’est pas réconcilié, et toutes les migrations sont appliquées à la main par l’utilisateur.

### Décision produit — liaison scolaire avec consentement (Phase 7)

- Le compte GradeTrack reste sous le contrôle de l'élève. En mode autonome, il définit ses référentiels et saisit ses notes. Une invitation ne donne aucun accès ; la liaison n'est active qu'après acceptation dans GradeTrack avec l'adresse e-mail invitée et vérifiée.
- Un élève peut accepter plusieurs établissements simultanément. Chaque établissement conserve ses référentiels de classe et ses données officielles, cloisonnés des autres liaisons.
- Dès qu'une liaison est active, les administrateurs et professeurs autorisés chargent/saisissent les notes institutionnelles et l'emploi du temps officiel ; la saisie de notes par l'élève est désactivée. L'élève consulte sa progression et génère ses plans. Les notes personnelles déjà enregistrées restent visibles séparément ; les données officielles gardent leur provenance.
- L'emploi du temps institutionnel est la source prioritaire et l'élève ne peut pas le modifier. Les propositions de plan d'étude doivent s'adapter aux horaires de tous les établissements liés ; les conflits ne doivent jamais être résolus silencieusement.
- À la révocation, couper les accès futurs et conserver l'historique visible par l'élève avec sa provenance. L'invitation in-app pour l'e-mail vérifié et les rôles admin/professeur sont décidés. Proposition de sécurité pour le premier incrément : invitation annulable par l'établissement et expirant après 30 jours ; tout horaire institutionnel est une contrainte dure, et les chevauchements sont signalés sans générer de proposition sur la plage ambiguë. Conserver les notes personnelles antérieures séparément. Auditer les policies existantes et préserver l'interdiction d'auto-affectation de 0003 ; aucun accès ne doit être ouvert avant tests RLS négatifs.
- Écarts du schéma actuel à résoudre : `eleve.classe_id` ne permet qu'une classe, la liaison élève-établissement ne porte pas de classe, `note` ne stocke pas sa source établissement et `matiere` est globale. Les helpers RLS existants donnent au personnel lié un accès étudiant global plutôt que par source ; une migration et des policies spécifiques sont nécessaires avant l'activation du mode établissement.

### Blueprint d'implémentation — Phase 7 (conception, non codé)

1. **Liaison et inscription** : garder un consentement distinct par établissement et modéliser l'inscription de l'élève à une ou plusieurs classes. Une invitation en attente, présentée dans GradeTrack au compte dont l'e-mail est vérifié, ne donne aucun droit avant acceptation. L'acceptation doit être atomique et ne peut cibler qu'une invitation correspondant à l'utilisateur authentifié. Proposition : annulation par l'établissement et expiration après 30 jours.
2. **Données institutionnelles** : rattacher les matières/référentiels aux classes (réutiliser `maquette_pedagogique` pour l'association matière/classe et ajouter le référentiel de types d'évaluation par classe), et chaque note officielle à son inscription/source d'établissement. Les notes personnelles déjà présentes restent distinctes. En mode B2B, seuls les admins et les professeurs autorisés pour la classe saisissent les notes officielles ; la saisie élève est désactivée tant qu'une liaison est active.
3. **RLS** : remplacer les contrôles génériques d'accès au dossier élève pour ces tables par des contrôles fondés sur la liaison active, l'établissement et la classe de la ligne. L'élève lit ses données ; les admins gèrent leur établissement et les professeurs ne voient que les classes qui leur sont attribuées. La révocation ferme les accès futurs mais ne supprime pas l'historique.
4. **Emploi du temps et plans** : les horaires de toutes les classes liées sont en lecture seule côté élève et constituent des contraintes dures pour les plans. Par défaut, les chevauchements sont signalés et bloquent les propositions sur les plages concernées ; aucune école n'est choisie silencieusement.
5. **Tests avant déploiement** : couvrir acceptation avec e-mail vérifié, refus d'e-mail différent/non vérifié, invitation en attente sans accès, isolation entre deux établissements, refus d'insertion élève en mode connecté, accès du personnel non lié refusé, révocation, et lecture persistante de l'historique par l'élève. Tester en environnement local/staging seulement ; ne pas appliquer à la production sans autorisation explicite.

### Décision retenue — persistance des recommandations de phase 4

La table `recommandation_ia` est déjà dans `0001_schema_initial.sql`. La décision de l'utilisateur est de restreindre la lecture à l'élève concerné et à l'admin système, sans parent ni personnel scolaire lié. La migration 0009 remplace sa policy de lecture et autorise l'insertion uniquement lorsque `eleve_id = current_eleve_id()` ; les policies de modification/suppression restent admin-only.

- **Génération :** `POST /recommandations/generer` ne prend pas d'identifiant d'élève ; il résout le profil à partir du JWT, calcule les moyennes pondérées générale et par matière, puis persiste un conseil pour toute moyenne sous 10/20. Les appels répétés évitent de réinsérer une recommandation au contenu identique.
- **Lecture :** `GET /recommandations` liste les recommandations de l'élève courant. Un admin doit fournir `eleve_id` explicitement ; le filtre RLS demeure actif.
- **Limite acceptée de l'option A :** un élève autorisé à insérer ses propres lignes peut aussi insérer directement du contenu arbitraire dans ces lignes via l'API Supabase avec son JWT. La règle garantit l'isolation inter-élèves, pas l'origine du texte. Aucun secret privilégié n'est utilisé.
- **Interface :** le dashboard élève présente les recommandations, permet leur génération et recharge la liste persistée après le POST. Les états chargement, vide et erreur sont couverts par tests ; la génération réelle du compte vérifié n'a rien créé puisque ses moyennes dépassent 10/20.

La migration 0009 révoque les grants `PUBLIC`/`anon` et rétablit les privilèges SQL nécessaires au rôle `authenticated`, sous les policies RLS. L'utilisateur confirme l'avoir exécutée manuellement dans Supabase. L'historique, les grants réels et les policies distantes ne sont pas vérifiés ; le test pgTAP n'a pas ete execute faute d'outils locaux. Eviter toute reexecution directe ou `db push` avant reconciliation de l'historique.

### Résumé de recherche sécurité (14 novembre 2026)

- **[OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) :** moindre privilège, refus par défaut, autorisation vérifiée à chaque requête et tests des permissions.
- **[OWASP API1:2023 (BOLA)](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) :** chaque endpoint qui reçoit un identifiant doit vérifier l'accès à l'objet ; l'identifiant ne suffit pas comme preuve d'autorisation.
- **[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) :** les grants déterminent si une opération est permise au rôle SQL ; les policies déterminent sur quelles lignes. Les tests doivent couvrir les cas allow et deny pour les opérations exposées.
- **[Clés API Supabase](https://supabase.com/docs/guides/getting-started/api-keys) :** la clé `secret`/`service_role` contourne RLS. Elle ne doit jamais atteindre le navigateur ; tout endpoint serveur qui l'utilise doit appliquer ses propres contrôles d'authentification et d'appartenance.
- **[NIST SP 800-53 Rev. 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) :** catalogue de contrôles sécurité/confidentialité ; il complète les règles applicatives, sans déterminer à lui seul l'audience produit de cette table.
- **Modern Web Guidance (`privacy`, `security`) :** minimiser les données, limiter leur usage au but prévu, éviter un fournisseur tiers inutile et traiter les protections navigateur comme un complément — pas comme un remplacement de l'autorisation backend/RLS.
- **Limite de portée de la revue initiale :** revue des migrations et du code local, pas un pentest. La préparation de la migration et de l'API décrite ci-dessus est postérieure à cette recherche ; les tests SQL restent à exécuter localement.

AI-0 (cadrage produit/confidentialité) et le Notebook AI-1 à AI-7 restent distincts. Ils complètent les phases originales et ne les remplacent pas.

## 5. Partage du travail entre les agents

### Répartition conseillée

| Outil | Lui confier | Lui éviter |
|---|---|---|
| **Cline** | Micro-tâches d’implémentation bien bornées, 1 objectif et au plus 2–3 fichiers annoncés ; corrections mécaniques, composants isolés, tests ciblés. Démarrer une nouvelle tâche pour chaque jalon indépendant et garder ses checkpoints visibles. | Décisions d’architecture de plusieurs phases, gros refactor, modifications SQL/RLS sans revue, scripts de contournement, changements hors liste de fichiers. Les modèles proposés dans les anciens documents comme gratuits doivent être revérifiés dans le sélecteur d’aujourd’hui. |
| **Agent VS Code** | Exploration et explication d’une zone, planification/revue locale, tâche multi-étapes encadrée, édition avec le terminal et le diff sous les yeux. Utiliser d’abord le mode Ask/Plan, puis Agent seulement pour une spécification courte. | Approbation globale de tous les outils ; tâches vagues comme « améliore tout le projet » ; acceptation automatique d’un diff volumineux. |
| **Antigravity** | Revue indépendante d’un plan ou d’une architecture, test visuel dans le navigateur de `localhost`, capture des erreurs console/réseau et revue du diff d’une tranche déjà délimitée. Vérifier la version et la disponibilité effective du navigateur agent sur ce compte. | Travail simultané sur les mêmes fichiers qu’un autre agent ; accès non nécessaire aux secrets, à Supabase production ou à tout le système ; mode à permissions larges pour économiser quelques clics. |
| **Toi, propriétaire du projet** | Choisir les priorités, approuver le plan de données, examiner le diff, décider du merge/commit, exécuter ou observer le test d’usage et valider les compromis. | Laisser un agent décider seul d’un changement irréversible de données, de sécurité ou de périmètre. |

VS Code propose aujourd’hui les modes Ask, Plan et Agent, le choix du modèle et des niveaux de raisonnement ; commence par Ask/Plan et garde les permissions manuelles. Voir la [documentation officielle des modes de travail VS Code](https://code.visualstudio.com/learn/foundations/introduction-to-agent-first-development), [l’usage du Chat dans VS Code](https://code.visualstudio.com/docs/agents/run/chat-view) et les [réglages de sécurité des agents](https://code.visualstudio.com/docs/agents/reference/ai-settings).

La documentation actuelle d’Antigravity décrit un agent navigateur capable d’interagir avec une application locale et de vérifier console/requêtes, mais la disponibilité dépend de la version, de la surface et du compte. Les notes officielles indiquent notamment un déploiement progressif pour l’application desktop et des prérequis de version pour les autres surfaces. Vérifier [Browser use](https://antigravity.google/docs/browser/) et les [permissions Antigravity](https://antigravity.google/docs/agent-permissions?app=antigravity) avant de lui ouvrir le projet. Garder les commandes, modifications et actions navigateur sous revue.

Cline conserve ses tâches, checkpoints et l’estimation d’usage ; ses propres recommandations insistent sur une tâche par objectif et sur le fait que l’historique, les fichiers lus et les sorties de commandes consomment le contexte. Voir [Task management et coûts Cline](https://docs.cline.bot/core-workflows/task-management). Les anciens modèles OpenRouter de contexte sont une photographie historique, pas une garantie de gratuité ou de disponibilité aujourd’hui.

### Règles de travail à appliquer à chaque tâche

1. **Une tâche = un résultat vérifiable.** Exemple : « faire afficher les moyennes de phase 3.4 », pas « construire tout l’AI learning platform ».
2. **Commencer par une lecture seule** : statut Git, fichiers concernés, routes/API et schéma réel si données ou droits d’accès impliqués.
3. **Écrire la liste des fichiers autorisés dans le prompt** ; arrêter si une autre modification devient nécessaire et demander une nouvelle tâche.
4. **Préserver les changements déjà présents.** Interdire `git reset --hard`, `git clean`, suppressions en masse, install, modification de `.env.local`, tâches planifiées Windows et scripts de persistance, sauf demande précise.
5. **Ne jamais transmettre les secrets** : ne pas lire/imprimer `.env.local`; ne pas coller clés, jetons, identifiants de production ou données d’élèves dans les prompts.
6. **Utiliser un modèle léger sur une tâche déjà spécifiée.** Réserver le modèle plus fort à la revue d’architecture, de sécurité/RLS, des migrations et du résultat final. Ne pas faire exécuter la même tâche à plusieurs agents en parallèle.
7. **Vérifier le résultat** : diff, commandes exactes, sortie réelle, interface et limite restante. Si une commande ne tourne pas, noter « non vérifié » ; ne pas inventer de script pour masquer l’échec.
8. **Aucun commit automatique.** Le propriétaire relit puis décide ce qui doit être committé ou synchronisé.

### Séquence économique et sûre pour une fonctionnalité

1. **Moi/agent de planification :** inspecter, produire un plan de moins d’une page, lister les fichiers et les tests, sans éditer.
2. **Winson :** valider l’objectif et le périmètre.
3. **Cline ou agent VS Code :** implémenter une seule petite tranche avec le modèle léger, sans toucher aux fichiers hors liste.
4. **Vérification locale :** lancer d’abord le contrôle le plus ciblé, puis la vérification plus large nécessaire ; relever les erreurs exactes.
5. **Antigravity :** revue visuelle/navigateur indépendante et critique des cas limites, sans deuxième édition simultanée.
6. **Winson :** relire le diff et l’écran, accepter ou demander une correction ciblée ; créer le commit seulement après cette revue.

Cela réduit le contexte répété, évite de payer deux modèles pour le même travail et garde une seule source de vérité dans le dépôt.

## 6. Prompts de reprise prêts à copier

### Agent VS Code — cadrage de la phase 5

```text
Projet : GradeTrack-Evolve, racine du dépôt ouverte dans le workspace.
Objectif unique : cadrer la prochaine étape originale, phase 5 (disponibilités
et plans d'étude), sans encore créer de schéma ni modifier les données.

Lis le résumé de phase 5 dans le rapport, les modèles/API actuels et les
instructions locales. Le document .docx original de roadmap manque au dépôt :
sépare les exigences confirmées des décisions produit manquantes. Propose un
parcours minimal élève, les règles de créneaux/conflits, le modèle de données
privé avec RLS, les endpoints et les tests. N'invente pas de génération
automatique ou de règles calendaires. Si une décision bloque le schéma, demande
uniquement cette décision. Ne touche pas à Supabase production, ne committe pas
et mets à jour le rapport, le handoff et la file après cadrage.
```

> Les trois prompts qui suivent sont conservés comme historique de travail 3.3/3.4 ; ils ne sont plus les prochaines tâches.

### A. Cline — audit local en lecture seule

```text
Projet : GradeTrack-Evolve, ouvert dans ce workspace VS Code.
Objectif unique : préparer la vérification du jalon 3.3, sans modifier le dépôt.

Lis les instructions locales Agent.md/.clinerules et les fichiers utiles de
app/dashboard/notes, components/notes, lib/api/notes.ts, lib/actions/auth.ts,
les routes/backend de notes et les migrations Supabase concernées.
Commence par relever git status --short et ne touche à aucun changement existant.

Ne modifie/crée/supprime aucun fichier. N’installe rien. N’exécute aucune
commande destructive ou de déploiement. Ne lis ni n’imprime les valeurs de
.env.local. Ne touche pas à Supabase production.

Rapporte seulement :
1. chemin actuel de création/liste d’une note et URL d’API utilisée ;
2. prérequis backend et données matière/trimestre ;
3. commandes de vérification déjà définies dans le projet ;
4. écarts entre code, schéma et handover ;
5. une recommandation de test manuel pour vérifier create → list → reload.

Ne considère rien comme vérifié si tu ne l’as pas exécuté. Ne crée pas de
script de diagnostic. Termine en indiquant explicitement qu’aucun fichier
n’a été modifié.
```

### B. Cline — après validation du parcours 3.3, implémenter 3.4

```text
Objectif unique : terminer le jalon original GradeTrack 3.4, le tableau de
bord élève de visualisation des notes, sans remplacer ni reporter aucune
fonction originale de GradeTrack.

Avant d’éditer : lis le schéma SQL réel, lib/api/notes.ts, les écrans de
saisie/liste existants, app/dashboard/page.tsx, Agent.md/.clinerules et
l’état Git. Préserve tous les changements préexistants. Si une API, un champ
ou une matière nécessaire n’existe pas, arrête-toi et rapporte l’écart.

Périmètre maximum : les fichiers du dashboard déjà présents et les deux
composants de visualisation de la phase 3.4. N’ajoute pas d’endpoint,
migration, service IA, dépendance ou fichier non listé dans ton plan accepté.
Propose d’abord la liste exacte de fichiers et attends mon accord.

Comportement requis : chiffres dérivés des notes réelles seulement, moyenne
par matière et évolution quand l’historique le permet ; état vide guidant
vers la saisie ; chargement et erreur explicites ; fonctionnement B2C sans
classe/trimestre ; navigation visible vers les notes. Ne simule pas de
résultats ni une IA déjà connectée.

Après accord, implémente uniquement ce périmètre, lance les contrôles ciblés
existants et rapporte commandes, résultats, limites et fichiers modifiés.
Ne committe pas. Si un contrôle ne peut pas tourner, dis « non vérifié » et
n’invente pas de script de contournement.
```

### C. Antigravity — revue navigateur indépendante, sans édition

```text
Ouvre dans ton navigateur intégré l’application GradeTrack déjà lancée dans
VS Code, à l’URL visible par l’utilisateur. Vérifie le parcours élève du
dashboard et de la saisie/liste des notes uniquement avec un compte de test
déjà connecté. N’affiche ni ne transmets de secret et ne touche pas aux
données Supabase de production.

Travail en lecture seule : ne modifie aucun fichier et ne lance aucune
commande de réparation. Rapporte les écrans observés, erreurs console ou
requêtes échouées, comportement sans notes, comportement après rechargement
et différences entre résultat attendu et résultat réel. Ne crée pas de
données si le test exige une nouvelle note : demande à l’utilisateur de la
saisir et poursuis après son action.
```

## 7. Critère de réussite du prototype de concours

Le prototype ne doit pas se limiter à une interface séduisante ou à une réponse de chatbot. Il doit montrer une boucle d’apprentissage entière et vérifiable : l’élève enregistre un résultat ou importe un cours ; le Notebook répond avec des citations ; un diagnostic relie une erreur à un concept avec son niveau de certitude ; le tutorat propose une activité ciblée à partir de la source ; l’élève se réévalue ; GradeTrack affiche une évolution et l’élément de preuve associé. Une erreur ou indisponibilité de l’IA ne doit pas empêcher l’accès aux notes et aux fonctions originales.

Commencer avec une seule matière, un petit nombre de documents et un test supervisé. Mesurer la qualité des citations, les erreurs factuelles, le temps/coût par tâche, l’utilité pour l’élève et le résultat avant/après. Présenter honnêtement les limites de l’échantillon et ne pas attribuer une amélioration à l’IA sans éléments suffisants.

## 8. Sources et niveaux de confiance

### Sources projet fournies

- `sources/context.txt` : état de reprise détaillé, modèle de possession, défauts, contraintes, phases 1–8 et ancien ordre d’actions.
- `sources/context1.txt` : résumé du dépôt, stack et apprentissages des précédentes sessions.
- `sources/#-GradeTrack-Evolve-—-Prompts-adaptés-à-DeepSeek-V4-Flash.txt` : prompts originaux découpés par micro-étape.
- `GradeTrack_Evolve_Unified_Roadmap.docx` : roadmap unifiée qui préserve les phases 1–8 et ajoute les travaux AI-0 à AI-7, les portes de vérification et le chemin concours.
- Conversation « Competition Eligibility Analysis » : clarification explicite de l’utilisateur que le Notebook inspiré de NotebookLM doit s’ajouter à GradeTrack et que les fonctions/milestones originaux doivent être préservés.

### Niveaux de confiance

- Les résultats visibles de `/inscription`, `/login` et `/dashboard` sont des **observations historiques** des reprises précédentes. Les contrôles directs de cette reprise sont détaillés à la section 2.
- Les statuts des phases 1–8 et les anciens résultats 36/36 sont **rapportés par le handover** ; la suite backend complète n’a pas été rejouée ici. Cette reprise a relancé `test_note.py` (22/22), les tests frontend ciblés (9/9) et le typecheck.
- AI-0 à AI-7, l’ordre de travail, les critères de succès et les conseils d’usage des agents sont des **recommandations**. Ils ne sont pas des engagements de date ou des tâches déjà codées.
- Les règles, dates et critères de la compétition doivent être revérifiés auprès de sa source officielle avant toute soumission.

