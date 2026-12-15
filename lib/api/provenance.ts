import { appelApi } from "@/lib/api/client";

export type NoteProvenance = {
  note_id: string;
  inscription_id: string;
};

/** Renvoie la table { note_id -> inscription_id } pour les notes officielles. */
export async function fetchNotesProvenance(): Promise<Record<string, string>> {
  try {
    const lignes = await appelApi<NoteProvenance[]>("/notes/provenance");
    const map: Record<string, string> = {};
    for (const ligne of lignes) {
      map[ligne.note_id] = ligne.inscription_id;
    }
    return map;
  } catch {
    return {};
  }
}
