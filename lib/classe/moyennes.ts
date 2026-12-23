import type { AnomalieMoyenne } from "@/lib/api/moyennes";

const deuxDecimales = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Moyenne officielle, toujours avec deux décimales, comme sur un bulletin. */
export function afficherMoyenne(valeur: number | null | undefined): string {
  return valeur === null || valeur === undefined ? "—" : deuxDecimales.format(valeur);
}

/** « 1er », « 2e ex » : ex signale les ex æquo. */
export function afficherRang(rang: number | null, exAequo: boolean): string {
  if (rang === null) return "—";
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
export function decrireAnomalie({ manque, eleves_sans_saisie: n }: AnomalieMoyenne): string {
  const points: string[] = manque.map((type) => MANQUES[type]);
  if (n > 0) points.push(`${n} élève${n > 1 ? "s" : ""} sans note, ni absent, ni dispensé`);
  return points.join(", ");
}
