import type { NoteDetail, TrimestreOption } from "@/lib/api/notes";

type NoteClassable = Pick<NoteDetail, "trimestreId" | "dateEvaluation">;
export type NoteCalculable = NoteClassable & Pick<NoteDetail, "valeur" | "coefficient">;

export function moyennePonderee(notes: Pick<NoteDetail, "valeur" | "coefficient">[]): number | null {
  const coefficientTotal = notes.reduce((total, note) => total + note.coefficient, 0);
  if (coefficientTotal <= 0) return null;
  return notes.reduce((total, note) => total + note.valeur * note.coefficient, 0) / coefficientTotal;
}

/** Trimestres ou semestres de l'année en cours, dans l'ordre ; vide pour un élève relié à une école. */
export function periodesOffice(periodes: TrimestreOption[]): TrimestreOption[] {
  return periodes.filter((p) => p.calendrier && p.rang).sort((a, b) => (a.rang ?? 0) - (b.rang ?? 0));
}

/** Date locale au format des notes, « 2026-12-25 ». */
export function jourIso(date = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}`;
}

/** Période d'une note : la sienne, sinon celle de sa date. Rien pour une autre année scolaire. */
export function periodeDe(note: NoteClassable, office: TrimestreOption[]): TrimestreOption | null {
  const sienne = office.find((p) => p.id === note.trimestreId);
  if (sienne) return sienne;
  const annee = Number(office[0]?.dateDebut?.slice(0, 4));
  if (!annee || note.dateEvaluation < `${annee}-08-01` || note.dateEvaluation > `${annee + 1}-07-31`) return null;
  return office.filter((p) => (p.dateDebut ?? "") <= note.dateEvaluation).pop() ?? office[0];
}

/** Notes d'une période choisie dans l'écran ; une note sans période suit sa date. */
export function notesDeLaPeriode<N extends NoteClassable>(notes: N[], periodeId: string, office: TrimestreOption[]): N[] {
  return notes.filter((n) => (n.trimestreId ?? periodeDe(n, office)?.id) === periodeId);
}

/** Moyenne de chaque période de l'année, dans l'ordre. */
export function moyennesParPeriode(notes: NoteCalculable[], office: TrimestreOption[]) {
  return office.map((periode) => ({
    periode,
    moyenne: moyennePonderee(notes.filter((n) => periodeDe(n, office)?.id === periode.id)),
  }));
}

/**
 * Moyenne de l'année : (T1 + T2 + T3) / 3 ou (S1 + 2 × S2) / 3, comme à l'école, sur les périodes
 * déjà notées. Sans trimestres ni semestres, ou sans note cette année, toutes les notes comptent ensemble.
 */
export function moyenneAnnee(notes: NoteCalculable[], office: TrimestreOption[]): number | null {
  const notees = moyennesParPeriode(notes, office).flatMap(({ periode, moyenne }) =>
    moyenne === null
      ? []
      : [{ valeur: moyenne, coefficient: periode.calendrier === "semestre" && periode.rang === 2 ? 2 : 1 }],
  );
  return moyennePonderee(notees.length > 0 ? notees : notes);
}
