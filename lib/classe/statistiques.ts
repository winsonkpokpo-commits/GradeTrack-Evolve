import type { NoteEleve } from "@/lib/api/evaluations";

export type StatistiquesEvaluation = {
  /** Élèves qui ont composé. */
  presents: number;
  absents: number;
  dispenses: number;
  /** Moyenne de ceux qui ont composé, sur le barème. */
  moyenne: number | null;
  /** La même en comptant 0 pour chaque absent, comme dans les moyennes officielles. */
  moyenneAvecAbsents: number | null;
  max: number | null;
  min: number | null;
  /** Présents sous la moitié du barème. */
  sousLaMoyenne: number;
  /** Quatre tranches égales du barème ; la borne basse est incluse, le barème aussi. */
  tranches: { de: number; a: number; nombre: number }[];
};

export function statistiquesEvaluation(
  lignes: Pick<NoteEleve, "statut" | "valeur">[],
  bareme: number,
): StatistiquesEvaluation {
  const notes = lignes.flatMap((l) => (l.statut === "note" && l.valeur !== null ? [l.valeur] : []));
  const absents = lignes.filter((l) => l.statut === "absent").length;
  const total = notes.reduce((a, b) => a + b, 0);
  return {
    presents: notes.length,
    absents,
    dispenses: lignes.filter((l) => l.statut === "dispense").length,
    moyenne: notes.length ? total / notes.length : null,
    moyenneAvecAbsents: notes.length + absents ? total / (notes.length + absents) : null,
    max: notes.length ? Math.max(...notes) : null,
    min: notes.length ? Math.min(...notes) : null,
    sousLaMoyenne: notes.filter((n) => n < bareme / 2).length,
    tranches: [0, 1, 2, 3].map((i) => {
      const de = (bareme * i) / 4;
      const a = (bareme * (i + 1)) / 4;
      return { de, a, nombre: notes.filter((n) => n >= de && (n < a || (i === 3 && n <= a))).length };
    }),
  };
}
