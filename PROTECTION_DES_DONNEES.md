.# GradeTrack Evolve : protection des données

Registre des traitements et travail à faire avant d'accueillir de vrais élèves. Mis à jour le 25 décembre 2026.

Ce document prépare le travail d'un juriste ; il ne le remplace pas. Les articles cités viennent du livre V du Code du numérique du Bénin (loi n° 2017-20). La loi n° 2020-35 du 6 janvier 2021 l'a modifié : vérifier chaque article dans la version en vigueur.

La version pour le public est la page `/confidentialite`. Si une ligne change ici, elle change là-bas aussi (`lib/confidentialite.ts`).

## État actuel

Démonstration, avec des données fictives. Aucune déclaration n'a été faite à l'Autorité de protection des données personnelles (APDP).

## Registre des traitements (article 435)

| Traitement | But | Données | Personnes | Qui y accède | Durée |
|---|---|---|---|---|---|
| Comptes | Se connecter | Nom, prénom, e-mail, rôle, mot de passe chiffré par Supabase | Tous | La personne ; l'administrateur technique | Jusqu'à la suppression du compte |
| Suivi scolaire | Notes, moyennes, bulletins | Notes, rangs, appréciations, décisions du conseil | Élèves | Élève, parents acceptés, professeurs de la classe, direction | Jusqu'à la suppression du compte de l'élève |
| Vie de classe | Appel, cahier de texte, quiz | Absences et motifs, travail, réponses aux quiz | Élèves | Élève, parents acceptés, professeurs de la classe, direction | Jusqu'à la suppression du compte de l'élève |
| Liste et fiche d'élève | Inscrire et identifier | Nom, prénom, date de naissance, matricule, photo | Élèves | Direction, professeur principal ; photo sur le bulletin | La ligne de liste reste après la suppression du compte |
| Élèves à surveiller | Alerter les adultes de l'école | Baisse des notes, absences | Élèves | Professeurs de la classe, direction | Calculé à la lecture, non enregistré |
| Messagerie | Échanger entre parent et professeur | Messages, signalements | Parents, professeurs | Les deux personnes ; la direction si un message est signalé | Jusqu'à la suppression du compte d'un parent ou de l'élève |
| Entraide de la classe | S'aider entre élèves | Questions, réponses, signalements, nom de l'auteur | Élèves, professeurs, direction | Élèves et professeurs de la classe, direction ; pas les parents. Un message signalé est caché aux élèves | Jusqu'à la suppression du compte de l'auteur ; un message retiré reste visible des adultes |
| Carnets et Eureka | Réviser | Texte de cours, fiches, questions, exercices, dates d'examen | Élèves | L'élève seul | Jusqu'à la suppression ; photos et réponses aux exercices jamais gardées |
| Journaux | Garder la trace des changements | Auteur, date, valeur avant et après ; fichiers téléchargés | Professeurs, direction, élèves | Direction | Pas de durée fixée |

## Sous-traitants (article 386)

| Service | Rôle | Lieu |
|---|---|---|
| Supabase | Base de données, connexion, e-mails | Région du projet à relever dans le tableau de bord |
| Render | API | Francfort, Allemagne |
| Vercel | Site | Fonctions à Francfort ; pages servies par un réseau mondial |
| Cloudflare Workers AI | Eureka | Réseau mondial |
| Google | Connexion, si la personne la choisit | Réseau mondial |

Vikidia, Wikipédia, Wikiversité et Wikilivres ne sont pas des sous-traitants : le serveur leur envoie seulement les mots cherchés ou le titre d’un article, sans rien sur l’élève. Les images d’un article et les sites ouverts dans un cadre sont chargés par l’appareil de l’élève : ces sites voient donc son adresse IP, comme dans un nouvel onglet.

Cloudflare reçoit le texte ou la photo d'un cours, les questions de l'élève et ses réponses aux exercices qu'il fait corriger, sans nom, e-mail ni note ajoutés par GradeTrack. Pour une recherche, il reçoit les mots cherchés et la classe. Pour adapter les fiches et les quiz, il reçoit aussi un niveau de travail (bases, consolider, approfondir), déduit des notes et des quiz. Un élève peut quand même en écrire lui-même dans son cours ou sa question. [Engagement de Cloudflare sur ces contenus](https://developers.cloudflare.com/workers-ai/platform/privacy/).

## Mesures en place

- Les règles d'accès sont dans la base de données, table par table, et pas seulement dans les écrans.
- Un parent ou une école n'accède à rien sans l'accord de l'élève, et cet accord se retire.
- L'élève et le parent suppriment leur compte eux-mêmes, tout de suite.
- Les notes officielles corrigées, les bulletins rouverts et les fichiers téléchargés laissent une trace.
- Les fichiers PDF ne quittent pas l'appareil de l'élève.
- Aucun outil de publicité ni de mesure d'audience.

## À faire avant les vraies données

1. **Désigner le responsable des données** et publier son nom et son adresse (article 415). Régler `NEXT_PUBLIC_RESPONSABLE_DONNEES` et `NEXT_PUBLIC_CONTACT_DONNEES` dans Vercel, puis redéployer.
2. **Déclarer GradeTrack à l'APDP** (article 405).
3. **Demander l'autorisation de transfert hors du Bénin** (articles 391 et 407), ou choisir un hébergement qui l'évite.
4. **Vérifier l'accord du parent avant 16 ans** (article 446). Aujourd'hui, l'élève coche une case. La loi demande un effort raisonnable de vérification : par exemple, un e-mail de confirmation au parent. Un compte créé par le bouton Google de la page de connexion ne passe pas par cette case.
5. **Signer un contrat avec chaque école** : qui est responsable de quoi, pour les notes et les listes.
6. **Signer les contrats de sous-traitance** et passer aux offres payantes, prévues pour un usage professionnel.
7. **Fixer des durées** pour les anciennes listes, les journaux et les comptes inactifs, puis les appliquer automatiquement.
8. **Faire une analyse d'impact** (article 428) : le public est mineur, et une alerte porte sur la situation de l'élève.
9. **Écrire la marche à suivre en cas de fuite** (article 427) : prévenir l'APDP et les personnes sans délai.
10. **Répondre aux demandes de copie** : il n'existe pas encore de bouton. La loi donne au plus 60 jours (article 437).
