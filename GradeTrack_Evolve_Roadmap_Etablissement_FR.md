# GradeTrack Evolve — Roadmap du pack établissement (proposition)

**Statut : proposition à valider.** Rien de ce document n’est codé. L’ordre, le contenu et les décisions de la dernière section attendent la validation de l’utilisateur.

## Point de départ

Le parcours élève (MVP) est complet : notes, tableau de bord, plans d’étude, ressources, carnets IA, révisions, tutorat, maîtrise par matière.

Côté établissement, il existe déjà :

| Rôle | Ce qui existe |
|---|---|
| Admin établissement | Créer un établissement et ses classes, demandes d’accès admin, inviter élèves (avec consentement) et professeurs, référentiel de matières et coefficients par classe, périodes officielles, emploi du temps officiel, notes officielles. |
| Professeur | Invitation acceptée par le professeur, vue d’ensemble de la classe, saisie des notes officielles **élève par élève**, référentiel, emploi du temps. |
| Parent | Lien consenti par l’élève, résumé et notes de l’enfant. |
| Admin système | Page `/admin` vide (« La supervision globale du système apparaîtra ici »). |

Les manques les plus visibles :
- **Saisie lente** : une note à la fois, sans notion d’évaluation (un devoir pour toute la classe).
- **Pas de bulletin** : pas de moyenne officielle, de rang, d’appréciation ni de document à remettre, alors que c’est ce qu’un établissement attend en premier.
- **Mise en place manuelle** : chaque matière et coefficient se saisit à la main, chaque élève s’invite par e-mail, et il n’y a pas de passage d’une année à l’autre.
- **Aucune vie de classe** : pas d’appel, de cahier de texte ni de communication avec les familles.
- **Paramètres hérités** : le pays par défaut d’un établissement est encore `France` (`0001`).

Principe repris du MVP : **GradeTrack doit retirer des corvées, pas en ajouter.** Chaque fonctionnalité ci-dessous se juge à cette aune.

## Vue d’ensemble

| Phase | Objectif | Pour qui | Taille |
|---|---|---|---|
| E1 | Mise en place d’un établissement en une heure | Admin | M |
| E2 | Saisie des notes rapide et moyennes officielles | Professeur | L |
| E3 | Bulletins trimestriels et conseil de classe | Admin, professeur, parent | L |
| E4 | Vie de classe : appel et cahier de texte | Professeur, élève, parent | M |
| E5 | Communication famille-école | Parent, admin | M |
| E6 | Pédagogie augmentée par l’IA | Professeur | M |
| E7 | Traçabilité, conformité et exploitation | Admin, admin système | M |
| E8 | Modèle académique généralisé (semestres, université) | Tous | L |

Taille : S ≈ quelques jours, M ≈ une à deux semaines, L ≈ deux à quatre semaines, au rythme actuel.

**Ordre recommandé : E1 → E2 → E3**, puis E4 à E7 selon les retours, E8 en dernier. E1 à E3 forment le cœur : un établissement adopte un outil qui lui produit ses bulletins sans double saisie.

---

## E1 — Mise en place d’un établissement

Objectif : qu’un directeur ou un censeur ouvre son établissement, crée ses classes et y fasse entrer élèves et professeurs en moins d’une heure.

1. **Profil d’établissement béninois** : pays `Bénin` par défaut, type (CEG, lycée, collège privé, complexe scolaire), département et commune, modification du profil par l’admin.
2. **Niveaux et séries du Bénin** : 6e à 3e, 2nde à Tle avec les séries (A1, A2, B, C, D, E, F…). La classe choisit son niveau et sa série dans une liste au lieu d’un texte libre.
3. **Modèles de référentiel** : à la création d’une classe, le référentiel (matières et coefficients) est prérempli selon le niveau et la série. L’admin ne fait qu’ajuster. *Source des coefficients officiels à fournir ou valider (voir Décisions).*
4. **Code de classe** : chaque classe a un code court et un QR code. L’élève connecté le saisit, l’admin ou le professeur principal valide. Remplace l’invitation par e-mail, élève par élève. Le consentement de l’élève reste requis.
5. **Import d’une liste d’élèves** : coller ou importer une liste (nom, prénom, date de naissance) pour préparer la classe ; chaque élève rejoint ensuite par le code et se rattache à sa ligne. Pas de compte créé à la place de l’élève.
6. **Année scolaire, calendrier et passage de classe** : l’année devient un objet (2026-2027), découpée en trimestres ou en semestres selon l’établissement, et en fin d’année l’admin fait passer les classes (6e → 5e…) en conservant l’historique et les bulletins de l’année close.
7. **Équipe de direction** : plusieurs admins par établissement et des fonctions (directeur, censeur, surveillant général, secrétariat) avec des droits différenciés. Le professeur principal d’une classe est désigné.
8. **Tableau de bord de l’établissement** : effectifs, classes sans professeur, matières sans note sur la période, moyenne par classe.

Migrations prévues : profil, niveaux/séries, modèles de référentiel, code de classe, année scolaire, fonctions. Chaque migration avec son test SQL, comme aujourd’hui.

## E2 — Saisie des notes et moyennes officielles

Objectif : saisir un devoir pour toute la classe en deux minutes, et obtenir des moyennes conformes aux règles de l’établissement.

1. **Évaluation** comme objet : type (interrogation, devoir, composition), date, matière, période, barème, coefficient. La note officielle se rattache à une évaluation.
2. **Grille de saisie** : une évaluation ouvre la liste des élèves de la classe ; on tape les notes à la suite au clavier (Entrée passe à l’élève suivant), avec les mentions absent ou dispensé. Enregistrement automatique.
3. **Brouillon puis publication** : le professeur publie l’évaluation quand elle est complète. L’élève et le parent ne voient que les notes publiées.
4. **Calcul officiel** : moyenne d’interrogations, moyenne de matière, moyenne générale pondérée, rang dans la classe, moyennes trimestrielles et annuelles. Les règles sont paramétrables par établissement, mais un réglage par défaut suit la pratique béninoise. *Règle exacte à valider avec un bulletin réel (voir Décisions).*
5. **Statistiques d’évaluation** : moyenne, plus haute et plus basse note, répartition, élèves sous la moyenne, directement après la saisie.
6. **Saisie hors connexion** : la grille reste utilisable sans réseau et se synchronise au retour de la connexion. Utile dans les salles mal couvertes.

Lien avec le MVP élève : les notes publiées alimentent automatiquement le tableau de bord, la maîtrise par matière et les objectifs de l’élève, sans saisie de sa part.

## E3 — Bulletins et conseil de classe

Objectif : produire les bulletins de la classe sans recopier une seule note.

1. **Appréciations** : par matière (professeur) et générale (professeur principal), avec des appréciations types à choisir et modifier.
2. **Bulletin trimestriel** : matières, coefficients, moyennes, rang, appréciations, absences, décision et visa, au format de l’établissement (en-tête, logo). PDF par élève et pour toute la classe.
3. **Clôture de période** : une fois la période close, les notes et le bulletin sont verrouillés ; toute correction passe par une réouverture tracée.
4. **Conseil de classe** : vue de synthèse de la classe, distinctions (tableau d’honneur, encouragements, félicitations) et sanctions (avertissement, blâme) selon des seuils paramétrables, décision de fin d’année (passage, redoublement, orientation).
5. **Diffusion** : l’élève et le parent lié voient le bulletin dans l’application dès sa publication.

## E4 — Vie de classe

1. **Appel** : le professeur fait l’appel en début de cours depuis l’emploi du temps, en deux touches par élève absent ou en retard. Justification des absences par la vie scolaire.
2. **Cahier de texte** : séance faite, et travail à faire avec échéance.
3. **Lien avec l’élève** : le travail à faire apparaît dans le planning de l’élève, et le cours publié par le professeur peut s’ajouter en un clic à son carnet, avec fiches et quiz générés automatiquement.
4. **Ressources de classe** : documents partagés par le professeur à toute la classe.

## E5 — Communication famille-école

1. **Notifications au parent** : nouvelle note publiée, absence, bulletin disponible, travail à faire. Par e-mail d’abord (gratuit) ; SMS ou WhatsApp plus tard (payant, voir Décisions).
2. **Annonces** de l’établissement à une classe, un niveau ou tout l’établissement.
3. **Messagerie encadrée** professeur ↔ parent, liée à un élève, sans échange de numéros. La direction ne lit que les messages signalés, avec les 3 qui les précèdent (règle validée par l’utilisateur).
4. **Plusieurs parents par élève** et **un parent pour plusieurs enfants** dans des établissements différents, déjà en partie possible, à finaliser.

## E6 — Pédagogie augmentée par l’IA

Les règles actuelles restent en vigueur : seul du texte de cours est envoyé à l’IA, jamais de nom, d’e-mail ni de note.

1. **Quiz de classe** : le professeur génère un quiz depuis son cours (même moteur que les carnets), le relit et l’envoie à la classe.
2. **Difficultés de la classe** : résultats agrégés des quiz de classe par notion (« 60 % ratent la loi d’Ohm »), sans exposer le carnet personnel d’un élève.
3. **Élèves à surveiller** : alerte de décrochage calculée sans IA, à partir de la tendance des notes et des absences.
4. **Aide aux appréciations** : suggestions construites par des règles à partir des moyennes et de leur évolution, sans IA externe puisque les notes ne lui sont pas envoyées.

## E7 — Traçabilité, conformité et exploitation

1. **Journal des modifications** des notes officielles, appréciations et bulletins : qui, quand, avant et après. À faire tôt, dès E2, parce qu’une note officielle modifiée sans trace est un risque pour l’établissement.
2. **Supervision système** (`/admin`) : établissements, comptes, demandes en attente, quotas IA, santé de l’API.
3. **Exports** : notes et moyennes en CSV, et format attendu par les outils du ministère si l’établissement en a besoin *(à identifier)*.
4. **Protection des données** : registre des traitements, durées de conservation, droits d’accès, et conformité au cadre béninois de protection des données personnelles *(à vérifier avec un juriste avant le pilote)*.
5. **Hébergement du pilote** : quitter l’offre gratuite avant toute vraie donnée d’élève (prérequis déjà noté pour AI-7), et traiter la lenteur constatée (mise en veille de Render, serveur à Francfort, appels en série).

## E8 — Modèle académique généralisé

Reprend l’extension prévue dans la roadmap d’origine.

1. Calendrier au choix : trimestres, semestres ou périodes personnalisées.
2. Supérieur : unités d’enseignement (UE), éléments constitutifs (ECUE), crédits, validation et compensation.
3. Autres pays : niveaux, séries et règles de calcul en paramètres plutôt qu’en dur.

---

## Règles de calcul retenues (Bénin, secondaire général)

Source : règle décrite par l’utilisateur, confirmée par l’arrêté n° 002/MESTFP du 6 janvier 2017 (article 11), tel que reproduit par la presse. Un arrêté de 2019 (n° 012/MESTFP) a modifié les conditions de passage ; il faudra vérifier quel texte est en vigueur avant le pilote. Tout reste paramétrable par établissement.

| Étape | Formule |
|---|---|
| Moyenne des interrogations (MI) d’une matière | somme des notes d’interrogation de la période ÷ nombre d’interrogations |
| Moyenne de la matière pour la période | (MI + devoir 1 + devoir 2) ÷ 3, ou (MI + 3 devoirs) ÷ 4 avec un troisième devoir. Les devoirs sont le devoir surveillé et la composition. Au moins 2 interrogations et 2 devoirs par période. |
| Moyenne générale de la période | somme (moyenne de matière × coefficient) ÷ somme des coefficients |
| Moyenne annuelle, en trimestres | (T1 + T2 + T3) ÷ 3 |
| Moyenne annuelle, en semestres | (S1 + 2 × S2) ÷ 3 : le second semestre compte double |
| Passage en classe supérieure | moyenne annuelle ≥ 10/20 (et BEPC pour entrer en seconde) |
| Redoublement | moyenne annuelle < 10 et ≥ 6,50 au premier cycle, ≥ 7,50 au second cycle |
| En dessous | exclusion dans le public ; décision laissée à l’établissement dans le privé |
| Note manquante | 0 par défaut (interrogation ou devoir raté). GradeTrack signale l’absence à l’élève, au parent et au professeur, et l’établissement peut changer cette règle. |
| Calendrier | trimestres dans le privé, semestres dans le public : choisi par établissement à sa création |

La conduite est une note donnée par l’établissement, comptée comme une matière de coefficient 1. Les matières facultatives sont des matières à part entière, de coefficient 1, sans règle de points au-dessus de 10.

Distinctions et sanctions : tableau d’honneur, encouragements, félicitations, avertissement, blâme. Leurs seuils et le format du bulletin varient d’un établissement à l’autre : ce sont des réglages d’établissement, avec des valeurs par défaut à fixer à partir d’un bulletin réel.

### Modèles de coefficients (préremplis, modifiables)

| Classe | Coefficients |
|---|---|
| 6e, 5e | toutes les matières à 1 (arrêté de 2017, article 4, à confirmer) |
| 4e, 3e | à saisir par l’établissement pilote : pas de source trouvée |
| 2nde C et D | Maths 3, PCT 3, SVT 3 ; observé en 2nde C : français 1, anglais 2, EFS 1, histoire-géographie 1, philosophie 2 |
| 1re et Tle C | Maths 6, PCT 5, SVT 2 |
| 1re et Tle D | SVT 5, Maths 4, PCT 4 ; observé : français 2, anglais 2, EFS 1, histoire-géographie 2, philosophie 2 |
| 1re et Tle A1 | Français 5, Philosophie 4, Histoire-géographie 3, Maths 2, SVT 2 (coefficients du bac, arrêté de 2003, à confirmer pour les bulletins) |
| A2, B | à saisir par l’établissement pilote : pas de source trouvée |

Partout ailleurs : autres matières à 2, EPS à 1, conduite à 1, matières facultatives à 1.

Les modèles servent à préremplir le référentiel d’une classe (E1, point 3). L’établissement ajuste ensuite chaque coefficient.

### Ce que montrent trois bulletins réels (collège privé, second cycle)

Bulletins fournis par l’utilisateur : 2nde C (1er trimestre), Tle D (1er trimestre), 1re D (3e trimestre avec résultats annuels). Chaque total et chaque moyenne a été recalculé : tout concorde avec les règles ci-dessus.

- **Colonnes par matière** : coefficient, moyenne d’interrogations, devoir, composition, moyenne trimestrielle, moyenne coefficientée, rang dans la matière, appréciation.
- **Conduite** : une seule note, recopiée comme moyenne.
- **Arrondi** : affichage à deux décimales ; les calculs gardent la précision (la moyenne annuelle 13,55 ne se retrouve qu’à partir des moyennes trimestrielles non arrondies).
- **Rangs** : général et par matière, avec les ex æquo notés « ex » (25ex), classement de type 1, 2, 2, 4.
- **Moyennes par groupe** : littéraires (français, anglais, philosophie, histoire-géographie), scientifiques (maths, PCT, SVT), autres (EFS, EPS, conduite), chacune pondérée par les coefficients.
- **Moyenne générale** en chiffres et en lettres (« ONZE VIRGULE TRENTE »).
- **Résultats de la classe** : plus forte moyenne, plus faible moyenne, moyenne de la classe.
- **Distinctions et sanctions** : cases à cocher tableau d’honneur, encouragements, félicitations, avertissement, blâme. Observé : 11,30 → aucune ; 13,39 → tableau d’honneur et encouragements ; 14,12 → les trois. Seuils par défaut validés par l’utilisateur : tableau d’honneur ≥ 12, encouragements ≥ 13, félicitations ≥ 14. Avertissement et blâme : décidés par le conseil, sans seuil automatique.
- **Appréciations automatiques par matière**, d’après les moyennes observées : Excellent ≥ 18, Très bien ≥ 16, Bien ≥ 14, Assez-bien ≥ 12, Passable ≥ 10, Insuffisant ≥ 8, Médiocre ≥ 7, Très faible en dessous. Bornes validées par l’utilisateur (7,67 → Médiocre, 6,83 → Très faible).
- **Bilan annuel** (dernier trimestre) : moyenne et rang de chaque trimestre, moyenne et rang annuels, plus faible et plus forte moyenne annuelle de la classe, décision du conseil des professeurs (« Passe en classe supérieure »).
- **Mise en page** : en-tête République du Bénin et ministère, nom, adresse et logo de l’établissement, année, classe, effectif, nom, prénoms, matricule et photo de l’élève ; appréciation et signature du professeur principal ; appréciation et signature du chef d’établissement ; mention « Conserver précieusement ce bulletin. Aucun double ne sera établi. »
- **Coefficients réels de cet établissement** : 2nde C — français 1, anglais 2, EFS 1, histoire-géographie 1, philosophie 2, maths 3, PCT 3, SVT 3, EPS 1, conduite 1 (total 18). 1re et Tle D — français 2, anglais 2, EFS 1, histoire-géographie 2, philosophie 2, maths 4, PCT 4, SVT 5, EPS 1, conduite 1 (total 24). Ils diffèrent déjà de la règle « autres matières à 2 » : les modèles doivent rester modifiables.
- **Concurrence** : ces bulletins sont édités avec le logiciel « Digital School », présent au Bénin, au Niger et au Togo. GradeTrack se distingue par le parcours élève, les parents et l’IA, pas par le bulletin seul.

## Décisions à valider

1. **Ordre** : validé, E1 → E2 → E3.
2. **Règles de calcul** : réglées, et vérifiées sur trois bulletins réels. Seuils et appréciations validés.
3. **Coefficients** : modèles préremplis ci-dessus, modifiables. Les trous (4e, 3e, A2, B) seront saisis une fois par l’établissement pilote.
3 bis. **Trimestres ou semestres** : réglé. Choix par établissement (privé en trimestres, public en semestres), intégré à E1 au lieu d’attendre E8.
4. **Entrée des élèves** : code de classe avec validation par l’admin ou le professeur principal, plutôt que l’invitation par e-mail. D’accord ?
5. **Fonctions de direction** : quelles fonctions faut-il au départ (directeur, censeur, surveillant général, secrétariat, professeur principal) ?
6. **Notifications** : e-mail seulement au départ (0 €), SMS ou WhatsApp plus tard si un budget existe ?
7. **Messagerie professeur ↔ parent** : utile dès le départ, ou plus tard ?
8. **Établissement pilote** : y a-t-il déjà un établissement en vue ? Son fonctionnement réel guiderait E1 à E3.
