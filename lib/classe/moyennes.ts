import type { AnomalieMoyenne } from "@/lib/api/moyennes";
import { enFrancais, type Traducteur } from "@/lib/langue/traduire";

const deuxDecimales = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Moyenne officielle, toujours avec deux décimales, comme sur un bulletin. */
export function afficherMoyenne(valeur: number | null | undefined, t: Traducteur = enFrancais): string {
  return valeur === null || valeur === undefined ? "—" : t.langue === "en" ? valeur.toFixed(2) : deuxDecimales.format(valeur);
}

/** « 1er », « 2e ex » : ex signale les ex æquo. */
export function afficherRang(rang: number | null, exAequo: boolean, t: Traducteur = enFrancais): string {
  if (rang === null) return "—";
  if (t.langue === "en") {
    const fin = rang % 100 > 10 && rang % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][rang % 10] ?? "th");
    return `${rang}${fin}${exAequo ? " (tied)" : ""}`;
  }
  return `${rang}${rang === 1 ? "er" : "e"}${exAequo ? " ex" : ""}`;
}

/** Même arrondi que l'affichage : 9,996 s'affiche 10,00 et n'est pas sous 10. */
export function sousLeSeuil(valeur: number | null, seuil: number): boolean {
  return valeur !== null && Math.round(valeur * 100) / 100 < seuil;
}

type Periode = { id: string; nom: string; date_debut: string | null };

/** Rang de la dernière période commencée, ou null (année) si aucune n'a de date passée. */
export function periodeEnCours(periodes: Periode[], aujourdhui: string): number | null {
  const dates = periodes
    .map((p) => p.date_debut)
    .filter((d): d is string => d !== null)
    .sort();
  const commencees = dates.filter((d) => d <= aujourdhui).length;
  return commencees > 0 && commencees <= 3 ? commencees : null;
}

const MANQUES = {
  interrogation: "aucune interrogation",
  devoir: "aucun devoir",
  composition: "pas de composition",
  note: "aucune note",
} as const;

/** « aucune interrogation, pas de composition » */
export function decrireAnomalie({ manque, eleves_sans_saisie: n }: AnomalieMoyenne, t: Traducteur = enFrancais): string {
  const points: string[] = manque.map((type) => t(MANQUES[type]));
  if (n > 0) points.push(t("{0} élève{1} sans note, ni absent, ni dispensé", n, n > 1 ? "s" : ""));
  return points.join(", ");
}
