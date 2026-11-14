# GradeTrack Evolve
## Rapport d’état du projet et guide de reprise du codage

**État observé le 14 novembre 2026**
**Objet :** situer le projet par rapport à la roadmap unifiée, définir l’étape suivante et permettre à Cline, Antigravity ou un agent VS Code de reprendre des tâches courtes sans perdre le cap.

## Mise a jour du 14 novembre 2026

- L'utilisateur confirme que la connexion et l'authentification sont fluides. Cette confirmation couvre le parcours d'authentification, pas encore la phase 3.3 (creation, affichage et persistance d'une note).
- L'audit confirme que `/dashboard/notes` utilise le formulaire et la liste existants, qui appellent l'API FastAPI via `NEXT_PUBLIC_API_URL`.
- La valeur locale de `NEXT_PUBLIC_API_URL` pointait vers `http://localhost:3001`, alors que `.env.example` configure l'API sur `http://localhost:8000`. La valeur de `.env.local` a ete corrigee vers `http://localhost:8000` (ce fichier reste ignore par Git).
- Le navigateur controle ici n'a pas de session authentifiee et aucun serveur n'ecoutait sur les ports 3000, 3001 ou 8000 au moment du controle. Le test manuel de 3.3 reste donc a faire dans la session de test de l'utilisateur. Le backend autorise par defaut CORS sur le port 3000 ; si Next.js tourne sur 3001, ajouter cette origine a `CORS_ORIGINES` avant le test.
- A la demande de l'utilisateur, le travail 3.4 a demarre avant la confirmation manuelle de 3.3. `app/dashboard/page.tsx` et `components/dashboard/progression-dashboard.tsx` affichent maintenant les moyennes ponderees reelles, les moyennes par matiere, l'evolution chronologique et les etats chargement/erreur/vide. Ne pas declarer 3.3 ou 3.4 validees sans parcours navigateur et resultats connus.

## 1. Conclusion rapide

GradeTrack Evolve se trouve au **jalon A de la roadmap unifiée : stabiliser le parcours élève et vérifier le socle avant d’élargir le produit**. Une première inscription et une connexion ont réussi dans l’aperçu intégré de VS Code. La route `/dashboard` répond, mais le tableau de bord est encore un placeholder : il n’affiche pas les notes, les moyennes, la progression ni d’action utile pour commencer.

La prochaine étape recommandée est donc :

1. vérifier le parcours réel **connexion → saisie d’une note → affichage → rechargement** de la phase 3.3 ;
2. corriger les éventuels blocages d’API ou d’environnement dans ce parcours ;
3. terminer la phase originale **3.4**, en transformant le placeholder en tableau de bord alimenté par les notes ;
4. vérifier les graphiques avec des résultats connus avant d’annoncer la phase 3.4 comme terminée.

La piste IA ne remplace pas ces engagements. Elle reste parallèle : commencer son cadrage **AI-0** pendant la stabilisation, puis construire Notebook et RAG lorsque les frontières de données, le parcours élève et les accès sont suffisamment clairs. Aucun jalon original n’est supprimé ou considéré comme reporté.

## 2. Ce qui a été vérifié maintenant

Les points ci-dessous proviennent de l’aperçu intégré ouvert dans le vrai workspace VS Code, sur `http://localhost:3001`, et de sa sortie de développement visible. Ce sont des observations de cette session, différentes des états plus anciens consignés dans le handover.

| Élément | Observation du 13 nov. 2026 | Ce que cela permet de conclure |
|---|---|---|
| Inscription | L’utilisateur a indiqué que l’inscription avait réussi ; la sortie Next.js montre `POST /inscription 200`. | Un parcours d’inscription a fonctionné dans cette configuration. Cela ne vérifie pas tous les réglages de confirmation d’adresse ni les autres rôles. |
| Connexion | L’utilisateur a confirmé la connexion ; la sortie montre `POST /login 303`. | La redirection après connexion s’est produite. |
| Tableau de bord | `GET /dashboard 200`; le document VS Code affiche « Tableau de bord », « ÉLÈVE », « Se déconnecter », le texte « Vos notes et votre progression académique apparaîtront ici » et le compte connecté. | L’accès protégé fonctionne pour cette session ; l’écran est encore vide et provisoire. |
| Données académiques | Aucune note, moyenne, matière, courbe ou tâche de révision n’est visible dans le tableau. | Il faut encore vérifier la phase 3.3 et l’alimentation des données avant d’attribuer cette absence à un bug de graphique. |
| Serveur local | Le site visible est sur le port `3001`. `npm run dev` a d’abord été bloqué par PowerShell ; `npm.cmd run dev` a démarré Next.js. | Garder le port réellement affiché dans VS Code. Ne pas confondre cet aperçu avec une autre instance sur `3000`. |
| Dépôt | VS Code affiche **5 changements en attente** dans le contrôle de code source. | État exact des fichiers, distinction indexé/non indexé et contenu des différences à relever avant toute modification par un agent. Aucun commit n’a été créé par cette session. |

### Point d’environnement à contrôler en premier

Le handover décrit l’API FastAPI sur `http://localhost:8000`. L’éditeur VS Code montrait `NEXT_PUBLIC_API_URL=http://localhost:3001` dans `.env.local` lors de l’inspection. Cela peut être intentionnel, mais si l’application utilise cette variable pour joindre FastAPI, elle pointe alors vers le serveur Next.js et non vers le backend attendu. **C’est une piste à vérifier, pas encore un diagnostic confirmé.** Ne pas afficher ni copier les autres valeurs de `.env.local` : elles peuvent contenir des clés.

L’exécution du frontend est confirmée ; l’état du serveur FastAPI, son port réel et sa connexion depuis le navigateur ne sont pas encore confirmés.

## 3. Position par rapport à la roadmap unifiée

Les statuts ci-dessous distinguent le handover historique des observations locales récentes. « Rapporté » signifie que le document de reprise le dit ; cela ne signifie pas que les dépôts ou tests ont été réexaminés aujourd’hui.

| Jalon | État | Base et prochaine preuve requise |
|---|---|---|
| Phase 1 — schéma, tables et RLS initiales | Terminée selon le handover | Le handover décrit la migration initiale comme complète. Le SQL n’a pas été réaudité dans cette mise à jour. |
| Phase 2 — fondations, Supabase Auth, rôles et middleware | Terminée selon le handover ; une inscription et une connexion réussissent maintenant dans le navigateur VS Code | Vérifier que les lignes de profil et d’élève sont provisionnées correctement, que le rôle est bon et que le comportement reste valide avec la confirmation d’adresse configurée. La correction durable du provisionnement n’est pas confirmée ici. |
| Phase 3.1 — lecture Classe/Matière | Terminée et validée selon le handover | Garder les règles de possession : Matière est un référentiel partagé ; Classe appartient à l’établissement ; l’élève a un accès en lecture seule. |
| Phase 3.2 — notes/trimestres côté backend | Terminée ; 36/36 tests pytest rapportés | Le trimestre peut rester nul pour l’élève B2C autonome sans classe. Ne pas rendre cette valeur obligatoire. Les tests n’ont pas été relancés aujourd’hui. |
| Phase 3.3 — saisie et liste des notes | Code livré, validation manuelle toujours ouverte | Le login ayant fonctionné, reprendre maintenant le parcours de saisie : créer une note, la retrouver dans la liste, recharger et confirmer sa persistance. |
| Phase 3.4 — visualisation du tableau de bord | **À réaliser** ; placeholder observé | Construire les moyennes par matière et l’évolution à partir des notes réelles. Afficher un état vide guidé lorsqu’il n’y a pas encore de note, sans inventer de résultats. |
| Phase 3.5 — export CSV/PDF | Pas commencé selon le handover | Dépend des notes et du filtre de trimestre ; vérifier les colonnes/export et le refus d’accès aux données d’un autre élève. |
| Phase 4 — IA légère originale (stats, recommandation, persistance, erreurs) | Pas commencée selon le handover | Conserver cette piste originale même après l’ajout du Notebook. Dépend des statistiques et du parcours données. |
| Phase 5 — disponibilité et plans d’étude | Pas commencée selon le handover | Les plans restent des données privées de l’élève. Les sessions proposées doivent respecter les créneaux choisis. |
| Phase 6 — ressources extrascolaires | Pas commencée selon le handover | Amorçage du catalogue, correspondance par tags, affichage et feedback. |
| Phase 7 — établissement, professeur, liaison et temps réel | Pas commencée selon le handover | Revue humaine des accès RLS avant l’ouverture des données de notes aux rôles scolaires. |
| Phase 8 — parents, audit RLS, charge et migration d’hébergement | Pas commencée selon le handover | Accès parent en lecture seule, consentement/lien élève-parent et audit rôle par rôle. |
| AI-0 — cadrage produit et architecture IA | À cadrer | Choisir la première matière et le groupe d’élèves ; décider consentement, stockage, suppression, limites de fichiers et frontière fournisseur avant d’envoyer des documents à un modèle. |
| AI-1 à AI-7 — Notebook, ingestion/RAG, diagnostic, tutorat adaptatif, maîtrise, intégration et pilote | Pas de réalisation démontrée dans les éléments consultés | Construire des tranches verticales mesurables et liées aux sources ; ces travaux complètent les phases originales et ne les remplacent pas. |

### Dette et risques à ne pas perdre de vue

- **TypeScript / build :** le handover indique que `npx tsc --noEmit` avait trouvé 11 erreurs dans trois fichiers préexistants de phase 2. Leur état actuel n’a pas été revérifié. Tant que le typecheck et le build ne sont pas relancés, considérer ce risque comme ouvert.
- **Provisionnement Supabase :** le handover a décrit des chemins d’inscription qui pouvaient laisser manquer les profils ou la ligne `eleve`. L’inscription réussie aujourd’hui est un bon smoke test, mais ne prouve pas que chaque chemin est durablement corrigé. Ne pas relancer de suppression ou de modification SQL en production pour tester.
- **Accès et confidentialité :** toute donnée de note, de plan, de recommandation et tout document de cours doit rester attaché au bon élève et protégé par RLS. Avant d’ajouter le Notebook, lire les migrations SQL réelles et vérifier les politiques ; ne pas déduire un champ d’accès à partir du nom d’une table.
- **Référentiel Matière :** le handover signale qu’aucune étape ne définit clairement qui initialise le catalogue de matières. Décider si un seed suffit et consigner cette décision avant que le tableau de bord ou l’onboarding en dépendent.
- **Vérification :** une lecture de code ou un rendu visuel ne prouve pas qu’une fonctionnalité marche de bout en bout. Consigner séparément le statut du code, des tests automatisés et de la vérification dans l’application.
- **Capacité et budget :** le contexte fourni décrit une machine limitée (4 Go de RAM, HDD) et un budget nul. Limiter les tâches aux fichiers nécessaires ; préférer les tests ciblés et un modèle cloud gratuit vérifié au moment de l’usage. Ne pas miser sur un modèle local lourd.
- **Calendrier concours :** les dates et critères de la compétition présents dans les sources sont un instantané de préparation. Revalider le règlement officiel, l’éligibilité, les pièces demandées et les dates avant de planifier la soumission.

## 4. Prochaine étape concrète

### Étape 0 — sécuriser le point de départ (lecture seule)

Avant de déléguer du code, relever dans le dépôt réel :

1. `git status --short` et la liste des différences ; ne pas réinitialiser, nettoyer, écraser ou committer automatiquement ;
2. les fichiers réellement présents sous `app/dashboard/notes`, `components/notes` et `lib/api/notes.ts` ;
3. la variable `NEXT_PUBLIC_API_URL` **sans imprimer les secrets**, le port réellement utilisé par FastAPI et les routes de notes ;
4. si le rôle et les lignes `utilisateur`/`eleve` du compte sont créés par un trigger ou par une action applicative ; inspecter les migrations avant toute conclusion.

**Résultat attendu :** une courte fiche des changements préexistants, de l’API utilisée par la saisie des notes, des commandes de vérification disponibles et des éventuels blocages. Pas de modification de code pendant cette étape.

### Étape 1 — fermer la phase 3.3 avec un test manuel simple

Avec le compte de test déjà créé, ouvrir `/dashboard/notes`, saisir une note dans une matière disponible, la voir apparaître, recharger la page et confirmer qu’elle est toujours là. Si l’élève autonome ne dispose pas encore d’une matière, arrêter et signaler le besoin de bootstrap du référentiel ; ne pas fabriquer un nouvel endpoint ou modifier le schéma pour contourner le problème.

**Porte de sortie :** la note est conservée après rechargement et l’accès reste limité au compte de l’élève. Si un backend indisponible ou une mauvaise URL empêche le test, corriger d’abord la configuration et refaire le même parcours.

### Étape 2 — implémenter la phase originale 3.4

Une fois 3.3 vérifiée, transformer `/dashboard` en vue de progression alimentée par les données réelles :

- accueil élève avec une prochaine action claire ;
- moyenne générale et moyennes par matière, avec mention du nombre de notes utilisées ;
- évolution des notes dans le temps lorsque l’historique est suffisant ;
- filtres matière/trimestre si les données et l’API les supportent ;
- état vide utile avec bouton vers la saisie si l’élève n’a aucune note ;
- chargement, erreur d’API et cas sans trimestre gérés sans écran blanc ;
- entrée visible vers la saisie/listing des notes.

Ne pas remplir les cartes avec des chiffres fictifs. Le Notebook peut apparaître comme une fonctionnalité à venir uniquement si le produit le souhaite, avec un statut clairement présenté ; ne pas simuler une IA déjà connectée.

**Porte de sortie :** vérifier les moyennes sur un jeu de notes connu pour au moins deux matières ; vérifier l’évolution avec plusieurs notes ; vérifier les vues vide, chargement et erreur ; s’assurer qu’une panne du backend ne casse pas la navigation ou l’authentification.

### Étape 3 — poursuivre sans effacer les engagements

Après 3.4, le chemin original continue avec 3.5, puis les phases 4, 5, 6, 7 et 8 selon leurs dépendances et contrôles de sécurité. En parallèle, démarrer AI-0 (décisions produit, confidentialité et données), puis AI-1/AI-2 pour un Notebook limité à une matière et un petit corpus. Le premier prototype de concours doit prouver une boucle complète : document de cours → réponse citée → diagnostic par concept → exercice ciblé → réévaluation → progression visible.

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

- Les résultats visibles de `/inscription`, `/login` et `/dashboard` dans VS Code sont des **observations directes de cette session**.
- Les statuts des phases 1–8, tests 36/36 et 11 erreurs TypeScript sont **rapportés par le handover** ; ils n’ont pas été rejoués ici.
- AI-0 à AI-7, l’ordre de travail, les critères de succès et les conseils d’usage des agents sont des **recommandations**. Ils ne sont pas des engagements de date ou des tâches déjà codées.
- Les règles, dates et critères de la compétition doivent être revérifiés auprès de sa source officielle avant toute soumission.

