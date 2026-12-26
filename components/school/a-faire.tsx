"use client";

import { useEffect, useState } from "react";
import { ListChecks, PenLine, RotateCcw } from "lucide-react";

import { fetchTravaux, type Travaux } from "@/lib/api/nouveautes";
import { useT } from "@/lib/langue/contexte";

const EVENEMENT = "gradetrack:travail-fait";

/** À appeler quand l'élève a terminé un travail : l'accueil et le menu se mettent à jour. */
export const annoncerTravailFait = () => window.dispatchEvent(new Event(EVENEMENT));

// L'accueil et le menu demandent la même chose au même moment : une seule requête.
let enCours: Promise<Travaux> | null = null;
const lireTravaux = () =>
  (enCours ??= fetchTravaux().finally(() => {
    enCours = null;
  }));

/** Travail qui attend l'élève ; null tant qu'on ne sait pas. En cas d'échec, les listes affichent déjà l'erreur. */
export function useTravaux(actif = true): Travaux | null {
  const [travaux, setTravaux] = useState<Travaux | null>(null);
  useEffect(() => {
    if (!actif) return;
    let monte = true;
    const lire = () =>
      void lireTravaux()
        .then((lus) => monte && setTravaux(lus))
        .catch(() => undefined);
    lire();
    window.addEventListener(EVENEMENT, lire);
    return () => {
      monte = false;
      window.removeEventListener(EVENEMENT, lire);
    };
  }, [actif]);
  return travaux;
}

export const totalTravaux = (x: Travaux | null) => (x ? x.exercices + x.quiz + x.rattrapages : 0);

/** En haut de l'accueil : ce que les professeurs attendent, et un toucher pour y aller. */
export function AFaire() {
  const t = useT();
  const travaux = useTravaux();
  if (!travaux || totalTravaux(travaux) === 0) return null;
  const { exercices, quiz, rattrapages } = travaux;
  const liens = [
    { n: exercices, ancre: "titre-mes-exercices", icone: PenLine, texte: t("{0} exercice{1}", exercices, exercices > 1 ? "s" : "") },
    { n: quiz, ancre: "titre-mes-quiz", icone: ListChecks, texte: t("{0} quiz", quiz) },
    { n: rattrapages, ancre: "titre-rattrapages", icone: RotateCcw, texte: t("{0} séance{1} à reprendre", rattrapages, rattrapages > 1 ? "s" : "") },
  ].filter((l) => l.n > 0);
  return (
    <nav aria-labelledby="titre-a-faire" className="mt-5 rounded-2xl bg-sable p-4 text-indigo-900">
      <h2 className="text-lg font-bold" id="titre-a-faire">{t("Vos professeurs vous attendent")}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {liens.map(({ ancre, icone: Icone, texte }) => (
          <li key={ancre}>
            <a
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-900 px-4 font-bold text-white transition-colors hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-900"
              href={`#${ancre}`}
            >
              <Icone aria-hidden="true" className="h-5 w-5 shrink-0" />
              {texte}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
