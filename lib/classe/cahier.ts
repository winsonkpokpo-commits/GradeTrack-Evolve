import type { DocumentFamille, Travail } from "@/lib/api/cahier";
import { ajouterLien, ajouterTexte, creerCarnet, fetchCarnets } from "@/lib/api/carnets";
import { jourLong, maintenant } from "@/lib/classe/appel";

/** « pour aujourd’hui », « pour demain », « en retard », puis la date. */
export function echeance(iso: string, aujourdhui = maintenant().jour): string {
  const ecart = Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${aujourdhui}T12:00:00Z`)) / 86_400_000);
  if (ecart < 0) return `en retard, c’était pour ${jourLong(iso)}`;
  if (ecart === 0) return "pour aujourd’hui";
  if (ecart === 1) return "pour demain";
  return `pour ${jourLong(iso)}`;
}

/** Travaux encore utiles : un travail fait disparaît une fois sa date passée. */
export function travauxUtiles(travaux: Travail[], aujourdhui = maintenant().jour): Travail[] {
  return travaux.filter((t) => !t.fait || t.a_rendre_le >= aujourdhui);
}

/** Range le document dans le carnet de sa matière, créé au besoin. */
export async function ajouterAuCarnet(document: DocumentFamille): Promise<string> {
  const nom = document.matiere.trim().toLocaleLowerCase("fr");
  const existant = (await fetchCarnets()).find((c) => c.titre.trim().toLocaleLowerCase("fr") === nom);
  const carnet = existant ?? (await creerCarnet({ titre: document.matiere.slice(0, 120) }));
  if (document.url) await ajouterLien(carnet.id, { titre: document.titre, url: document.url });
  else await ajouterTexte(carnet.id, { titre: document.titre, contenu: document.contenu ?? "" });
  return carnet.id;
}

export const ajouterJours = (iso: string, n: number): string => {
  const [a, m, j] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
};
/** 1 : lundi … 7 : dimanche. */
export const numeroJour = (iso: string): number => new Date(`${iso}T12:00:00Z`).getUTCDay() || 7;

/** Du lundi au samedi de la semaine de ce jour. */
export function semaineDe(iso: string): string[] {
  const lundi = ajouterJours(iso, 1 - numeroJour(iso));
  return Array.from({ length: 6 }, (_, i) => ajouterJours(lundi, i));
}

/** Pas de cours le dimanche : on passe au lundi. */
export const jourDeCours = (iso: string): string => (numeroJour(iso) === 7 ? ajouterJours(iso, 1) : iso);

/** Travaux rangés par date ; ceux en retard d'abord, ensemble. */
export function parEcheance(travaux: Travail[], aujourdhui = maintenant().jour): { cle: string; travaux: Travail[] }[] {
  const groupes = new Map<string, Travail[]>();
  for (const t of travaux) {
    const cle = t.a_rendre_le < aujourdhui ? "retard" : t.a_rendre_le;
    groupes.set(cle, [...(groupes.get(cle) ?? []), t]);
  }
  return [...groupes].map(([cle, liste]) => ({ cle, travaux: liste }));
}
