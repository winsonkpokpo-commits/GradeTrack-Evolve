import { appelApi } from "@/lib/api/client";

export type MaitriseMatiere = {
  matiere_id: string;
  matiere_nom: string;
  moyenne: number | null;
  nb_notes: number;
  coefficient_prochain: number;
  objectif: number | null;
  note_necessaire: number | null;
  objectif_atteint: boolean;
  fiches_total: number;
  fiches_maitrisees: number;
  fiches_a_reviser: number;
  dernier_quiz: { nb_correctes: number; nb_questions: number } | null;
  carnets: { id: string; titre: string }[];
};

export function fetchMaitrise(): Promise<MaitriseMatiere[]> {
  return appelApi("/maitrise");
}

export function fixerObjectif(matiereId: string, moyenneVisee: number): Promise<{ matiere_id: string; moyenne_visee: number }> {
  return appelApi(`/objectifs/${encodeURIComponent(matiereId)}`, {
    method: "PUT",
    body: JSON.stringify({ moyenne_visee: moyenneVisee }),
  });
}

export function retirerObjectif(matiereId: string): Promise<void> {
  return appelApi(`/objectifs/${encodeURIComponent(matiereId)}`, { method: "DELETE" });
}

/** Lit « 12 », « 12,5 » ou « 12.5 » ; null si ce n'est pas une note sur 20. */
export function lireNoteSur20(texte: string): number | null {
  const propre = texte.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(propre)) return null;
  const valeur = Number(propre);
  return valeur >= 0 && valeur <= 20 ? valeur : null;
}

export function formaterNote(valeur: number, locale = "fr-FR"): string {
  return valeur.toLocaleString(locale, { maximumFractionDigits: 2 });
}

/** Phrase de conseil pour le prochain devoir, selon l'objectif. */
export function conseilObjectif(ligne: MaitriseMatiere): string | null {
  if (ligne.objectif === null || ligne.note_necessaire === null) return null;
  const coef = formaterNote(ligne.coefficient_prochain);
  if (ligne.note_necessaire <= 0) {
    return `Objectif assuré : même un 0 au prochain devoir (coef ${coef}) vous laisse au-dessus de ${formaterNote(ligne.objectif)}.`;
  }
  if (ligne.note_necessaire > 20) {
    return `Un seul devoir (coef ${coef}) ne suffira pas pour atteindre ${formaterNote(ligne.objectif)} : visez au moins 20 et répartissez l’effort sur plusieurs devoirs.`;
  }
  return `Visez au moins ${formaterNote(ligne.note_necessaire)}/20 au prochain devoir (coef ${coef}) pour atteindre ${formaterNote(ligne.objectif)} de moyenne.`;
}
