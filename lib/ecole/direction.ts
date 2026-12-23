export type FonctionDirection = "directeur" | "censeur" | "surveillant";

export const FONCTIONS: { valeur: FonctionDirection; libelle: string; droits: string }[] = [
  {
    valeur: "directeur",
    libelle: "Directeur",
    droits: "Tous les droits, dont le profil de l’école, les années scolaires et l’équipe.",
  },
  {
    valeur: "censeur",
    libelle: "Censeur",
    droits: "Gère les classes, les professeurs, les élèves et les notes.",
  },
  {
    valeur: "surveillant",
    libelle: "Surveillant général",
    droits: "Consulte les classes et les notes, sans rien modifier.",
  },
];

/** Une API pas encore à jour n'envoie pas la fonction : tout le monde y est directeur. */
export function fonctionDe(etablissement: { fonction?: FonctionDirection }): FonctionDirection {
  return etablissement.fonction ?? "directeur";
}

export function libelleFonction(fonction: FonctionDirection): string {
  return FONCTIONS.find((f) => f.valeur === fonction)?.libelle ?? fonction;
}
