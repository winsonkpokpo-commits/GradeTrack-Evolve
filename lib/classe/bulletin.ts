import type { ContenuBulletin, Decision, Distinction, Groupe, Sanction } from "@/lib/api/bulletins";

export const DISTINCTIONS: Record<Distinction, string> = {
  felicitations: "Félicitations",
  encouragements: "Encouragements",
  tableau_honneur: "Tableau d’honneur",
};

export const SANCTIONS: Record<Sanction, string> = {
  avertissement_travail: "Avertissement travail",
  avertissement_conduite: "Avertissement conduite",
  blame: "Blâme",
};

export const DECISIONS: Record<Decision, string> = {
  passe: "Passe en classe supérieure",
  redouble: "Redouble",
  exclu: "Exclu",
};

export const GROUPES: Record<Groupe, string> = {
  litteraires: "Matières littéraires",
  scientifiques: "Matières scientifiques",
  autres: "Autres matières",
};

const UNITES = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze",
  "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf",
];
const DIZAINES = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

/** Entier de 0 à 99 en toutes lettres. */
function entierEnLettres(n: number): string {
  if (n < 20) return UNITES[n];
  const dizaine = Math.floor(n / 10);
  const reste = dizaine === 7 || dizaine === 9 ? n - (dizaine - 1) * 10 : n % 10;
  if (reste === 0) return dizaine === 8 ? "quatre-vingts" : DIZAINES[dizaine];
  const liaison = (reste === 1 || reste === 11) && dizaine < 8 ? " et " : "-";
  return `${DIZAINES[dizaine]}${liaison}${UNITES[reste]}`;
}

/** 12,05 → « douze virgule zéro cinq », comme sur les bulletins papier. */
export function moyenneEnLettres(valeur: number): string {
  const centiemes = Math.round(valeur * 100);
  const decimales = centiemes % 100;
  const entier = entierEnLettres(Math.floor(centiemes / 100));
  if (decimales === 0) return entier;
  return `${entier} virgule ${decimales < 10 ? "zéro " : ""}${entierEnLettres(decimales)}`;
}

/** « AGBO Ama » : l'ordre des listes de classe. */
export function nomBulletin({ eleve }: ContenuBulletin): string {
  return [eleve.nom?.toUpperCase(), eleve.prenom].filter(Boolean).join(" ") || "Élève";
}
