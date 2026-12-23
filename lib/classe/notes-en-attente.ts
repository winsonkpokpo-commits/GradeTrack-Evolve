import type { NoteEleve, SaisieNote } from "@/lib/api/evaluations";

/**
 * Notes tapées sans connexion, gardées sur l'appareil jusqu'à leur envoi.
 * Aucun nom n'est écrit : seulement l'inscription, la note et ce que le serveur
 * avait au moment de la saisie. La clé porte le compte : un autre utilisateur du
 * même appareil n'envoie jamais ces notes.
 */
export type NoteEnAttente = SaisieNote & { avant: Pick<NoteEleve, "statut" | "valeur"> };

const PREFIXE = "gt:notes:";
const cle = (compte: string, evaluationId: string) => `${PREFIXE}${compte}:${evaluationId}`;

export function lireNotesEnAttente(compte: string, evaluationId: string): NoteEnAttente[] {
  try {
    const lues: unknown = JSON.parse(localStorage.getItem(cle(compte, evaluationId)) ?? "[]");
    if (!Array.isArray(lues)) return [];
    return lues.filter(
      (n): n is NoteEnAttente =>
        typeof n?.inscription_id === "string" && typeof n.avant === "object" && n.avant !== null,
    );
  } catch {
    return [];
  }
}

/** Faux si l'appareil refuse d'écrire (navigation privée, mémoire pleine). */
export function garderNotesEnAttente(compte: string, evaluationId: string, notes: NoteEnAttente[]): boolean {
  try {
    if (notes.length === 0) localStorage.removeItem(cle(compte, evaluationId));
    else localStorage.setItem(cle(compte, evaluationId), JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}

const pareil = (a: Pick<NoteEleve, "statut" | "valeur">, b: Pick<NoteEleve, "statut" | "valeur">) =>
  a.statut === b.statut && a.valeur === b.valeur;

/**
 * Compare les notes gardées à celles du serveur. Conflit : la note a changé
 * ailleurs depuis la saisie ; c'est au professeur de choisir.
 */
export function rapprocher(lignes: NoteEleve[], gardees: NoteEnAttente[]) {
  const aEnvoyer: NoteEnAttente[] = [];
  const conflits: NoteEnAttente[] = [];
  for (const note of gardees) {
    const ligne = lignes.find((l) => l.inscription_id === note.inscription_id);
    if (!ligne || pareil(ligne, note)) continue;
    (pareil(ligne, note.avant) ? aEnvoyer : conflits).push(note);
  }
  return { aEnvoyer, conflits };
}
