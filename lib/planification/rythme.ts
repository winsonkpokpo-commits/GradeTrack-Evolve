import type { Rythme } from "@/lib/api/planning";

const CLE = "gradetrack:rythme";

export const RYTHMES: { valeur: Rythme; nom: string; detail: string }[] = [
  { valeur: "leger", nom: "Léger", detail: "30 min, une séance par jour" },
  { valeur: "normal", nom: "Normal", detail: "45 min, deux par jour au plus" },
  { valeur: "intense", nom: "Intense", detail: "1 h, trois par jour au plus" },
];

/** Le rythme choisi reste sur cet appareil. */
export function lireRythme(): Rythme {
  try {
    const garde = localStorage.getItem(CLE);
    return RYTHMES.find((r) => r.valeur === garde)?.valeur ?? "normal";
  } catch {
    return "normal";
  }
}

export function garderRythme(rythme: Rythme): void {
  try {
    localStorage.setItem(CLE, rythme);
  } catch {
    // Stockage refusé : le choix vaut pour cette visite.
  }
}
