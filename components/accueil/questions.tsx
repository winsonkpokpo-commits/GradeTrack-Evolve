"use client";

import { ChevronDown } from "lucide-react";
import { useT } from "@/lib/langue/contexte";

const QUESTIONS: [string, string][] = [
  [
    "GradeTrack est-il gratuit ?",
    "Oui, pour les élèves, les parents, les professeurs et les écoles.",
  ],
  [
    "Qui peut voir mes notes ?",
    "Vous, les parents que vous avez acceptés et, si vous rejoignez une classe, votre école. Vous pouvez retirer l’accès d’un parent ou quitter votre école.",
  ],
  [
    "Où vont mes données ?",
    "Elles servent au suivi scolaire et à rien d’autre : pas de publicité, pas de vente. La politique de confidentialité, en bas de la page d’accueil, dit ce qui est gardé et qui peut le voir.",
  ],
  [
    "Qui est Eureka ?",
    "Eureka est l’IA de GradeTrack. Elle lit le cours que vous ajoutez et prépare un résumé, des fiches, un quiz et une carte mentale. Vous pouvez aussi lui poser des questions sur ce cours.",
  ],
  [
    "Que reçoit Eureka ?",
    "Le texte ou la photo du cours, les messages que vous lui écrivez, vos réponses aux exercices et, pour un planning validé, les matières, les durées et le travail à faire. Jamais votre nom, votre adresse e-mail ni vos notes.",
  ],
  [
    "Eureka peut-elle se tromper ?",
    "Oui, comme toute IA. En cas de doute, votre cours et votre professeur ont raison.",
  ],
  [
    "Comment la moyenne est-elle calculée ?",
    "Dans chaque matière, elle réunit les interrogations, les devoirs et la composition. La moyenne générale tient compte des coefficients, que l’école peut ajuster.",
  ],
  [
    "Comment rejoindre ma classe ?",
    "Votre professeur ou votre école affiche un code. Saisissez-le dans « Mon école » ou scannez le QR code, puis l’école confirme.",
  ],
  [
    "Je suis parent. Comment suivre mon enfant ?",
    "Votre enfant vous invite depuis son espace, avec votre adresse e-mail. Créez ensuite votre compte avec cette même adresse.",
  ],
  [
    "Je suis professeur. Comment commencer ?",
    "Votre école vous invite avec votre adresse e-mail. Créez un compte avec cette même adresse, puis acceptez l’invitation.",
  ],
  [
    "Peut-on installer GradeTrack sur un téléphone ?",
    "Oui. Ouvrez le menu, puis « Installer l’application ». Il faut une connexion internet pour s’en servir.",
  ],
  [
    "Comment supprimer mon compte ?",
    "Les élèves et les parents le font eux-mêmes dans « Mon compte ». Pour un professeur ou une direction, il faut passer par l’administrateur de l’école.",
  ],
  [
    "Et pour les étudiants ?",
    "Un espace pour l’université est à venir. Pour l’instant, GradeTrack est fait pour le collège et le lycée.",
  ],
];

/** Les questions fréquentes. Plusieurs réponses peuvent rester ouvertes. */
export function Questions() {
  const t = useT();
  return (
    <div className="divide-y divide-slate-200 rounded-3xl bg-white px-4 sm:px-6">
      {QUESTIONS.map(([question, reponse]) => (
        <details className="group" key={question}>
          <summary className="flex min-h-14 cursor-pointer items-center gap-4 rounded-xl py-3 text-lg font-bold hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-700 [&::-webkit-details-marker]:hidden">
            {t(question)}<ChevronDown
              aria-hidden="true"
              className="ml-auto h-5 w-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <p className="max-w-prose pb-5 text-pretty">{t(reponse)}</p>
        </details>
      ))}
    </div>
  );
}
