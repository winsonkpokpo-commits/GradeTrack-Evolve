import type { NoteEnfant } from "@/lib/api/suivi";

export const SEUIL_MOYENNE = 10;

export type MatiereSuivie = {
  matiereId: string;
  nom: string;
  moyenne: number;
  nbNotes: number;
  derniere: NoteEnfant;
};

export type ResumeSuivi = {
  /** Moyenne de toutes les notes, pondérée par leur coefficient (comme le tableau de bord de l'élève). */
  moyenneGenerale: number | null;
  /** Écart entre la seconde et la première moitié des notes ; null sous 4 notes. */
  tendance: number | null;
  derniere: NoteEnfant | null;
  /** De la moyenne la plus faible à la plus haute : ce qui demande de l'attention d'abord. */
  matieres: MatiereSuivie[];
};

function moyennePonderee(notes: NoteEnfant[]): number | null {
  const total = notes.reduce((somme, n) => somme + n.coefficient, 0);
  if (total <= 0) return null;
  return notes.reduce((somme, n) => somme + n.valeur * n.coefficient, 0) / total;
}

export function nomMatiere(note: NoteEnfant): string {
  return note.matiereNom ?? "Matière";
}

export function resumeSuivi(notes: NoteEnfant[]): ResumeSuivi {
  const chronologie = [...notes].sort((a, b) => a.dateEvaluation.localeCompare(b.dateEvaluation));
  let tendance: number | null = null;
  if (chronologie.length >= 4) {
    const milieu = Math.floor(chronologie.length / 2);
    const avant = moyennePonderee(chronologie.slice(0, milieu));
    const apres = moyennePonderee(chronologie.slice(milieu));
    tendance = avant !== null && apres !== null ? apres - avant : null;
  }

  const parMatiere = new Map<string, NoteEnfant[]>();
  for (const note of chronologie) parMatiere.set(note.matiereId, [...(parMatiere.get(note.matiereId) ?? []), note]);
  const matieres = [...parMatiere].flatMap(([matiereId, lignes]) => {
    const moyenne = moyennePonderee(lignes);
    if (moyenne === null) return [];
    return [{ matiereId, nom: nomMatiere(lignes[0]), moyenne, nbNotes: lignes.length, derniere: lignes[lignes.length - 1] }];
  });
  matieres.sort((a, b) => a.moyenne - b.moyenne || a.nom.localeCompare(b.nom, "fr"));

  return {
    moyenneGenerale: moyennePonderee(chronologie),
    tendance,
    derniere: chronologie.length ? chronologie[chronologie.length - 1] : null,
    matieres,
  };
}
