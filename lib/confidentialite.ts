/** Contenu de la politique de confidentialité. Chaque phrase sert de clé à sa traduction (lib/langue/en.ts). */

/** Identité publiée par l'hébergeur du site, jamais écrite dans le code. */
export const RESPONSABLE = process.env.NEXT_PUBLIC_RESPONSABLE_DONNEES?.trim() || null;
export const CONTACT = process.env.NEXT_PUBLIC_CONTACT_DONNEES?.trim() || null;

/** Avant cet âge, un parent doit donner son accord (Code du numérique du Bénin, article 446). */
export const AGE_SANS_PARENT = 16;

export const DONNEES: [string, string][] = [
  ["Votre compte", "Nom, prénom, adresse e-mail et rôle. Avec Google, GradeTrack ne reçoit jamais votre mot de passe Google."],
  ["Votre scolarité", "Notes, moyennes, bulletins, absences, travail à faire et résultats des quiz."],
  ["Votre travail personnel", "Carnets, texte de vos cours, fiches, planning, dates d’examen et objectifs."],
  ["Ce que l’école ajoute", "Liste de classe, date de naissance, matricule et photo, si l’école les utilise."],
  ["Vos échanges", "Messages entre un parent et un professeur, au sujet d’un élève."],
];

export type Acces = "oui" | "non" | "signales";
/** Élève, parent accepté, professeurs de la classe, direction. */
export const QUI_VOIT: { quoi: string; acces: [Acces, Acces, Acces, Acces] }[] = [
  { quoi: "Notes de l’école, bulletins", acces: ["oui", "oui", "oui", "oui"] },
  { quoi: "Absences", acces: ["oui", "oui", "oui", "oui"] },
  { quoi: "Notes ajoutées par l’élève", acces: ["oui", "oui", "non", "non"] },
  { quoi: "Carnets et fiches", acces: ["oui", "non", "non", "non"] },
  { quoi: "Messages parent et professeur", acces: ["non", "oui", "oui", "signales"] },
];

export const SERVICES: [string, string][] = [
  ["Supabase", "Garde les comptes et les données, et envoie les e-mails de connexion."],
  ["Render", "Fait tourner les calculs de GradeTrack, en Allemagne."],
  ["Vercel", "Affiche le site."],
  ["Cloudflare", "Fait fonctionner Eureka. Cloudflare s’engage à ne pas entraîner d’IA avec ces contenus."],
  ["Google", "Seulement si vous choisissez de vous connecter avec Google."],
];

export const DUREES: [string, string][] = [
  ["Compte d’élève ou de parent", "Jusqu’à ce que vous le supprimiez. La suppression est immédiate et définitive."],
  ["Ligne de la liste de classe", "Nom, prénom et date de naissance écrits par l’école restent dans sa liste, même après la suppression du compte. Demandez à l’école de les retirer."],
  ["Compte de professeur ou de direction", "Jusqu’à la demande de suppression, faite à l’école."],
  ["Photo d’un cours", "Oubliée dès qu’Eureka l’a lue. Seul le texte que vous validez est gardé."],
  ["Fichier PDF", "Il reste sur votre appareil. GradeTrack n’en garde que le texte."],
];

export const DROITS: [string, string][] = [
  ["Voir", "Vos données sont dans votre espace. Vous pouvez en demander une copie."],
  ["Corriger", "Changez votre nom dans « Mon compte ». Pour une note de l’école, parlez à votre professeur."],
  ["Supprimer", "Élèves et parents suppriment leur compte dans « Mon compte »."],
  ["Retirer un accord", "Retirez l’accès d’un parent ou quittez votre école quand vous le voulez."],
  ["Vous opposer", "Écrivez-nous si vous refusez un usage de vos données."],
];

