import { appelApi, appelFichier } from "@/lib/api/client";

export type TypeExport = "liste" | "notes" | "moyennes" | "absences";

export type ExportsClasse = {
  /** true : toutes les matières, les moyennes et les absences. */
  direction: boolean;
  matieres: { id: string; nom: string }[];
  periodes: { rang: number; nom: string }[];
};

export type LigneJournalExport = {
  id: number;
  type: TypeExport;
  detail: string | null;
  classe: string;
  nb_lignes: number;
  le: string;
  auteur: string | null;
};

const e = encodeURIComponent;

export const fetchExports = (classeId: string) => appelApi<ExportsClasse>(`/classes/${e(classeId)}/exports`);

/** Chaque appel est inscrit au journal de l'école. `rang` 0 : l'année entière. */
export const telechargerExport = (
  classeId: string,
  demande: { type: TypeExport; matiere_id?: string; rang?: number },
) => appelFichier(`/classes/${e(classeId)}/exports`, { method: "POST", body: JSON.stringify(demande) });

export const fetchJournalExports = (etablissementId: string) =>
  appelApi<LigneJournalExport[]>(`/etablissements/${e(etablissementId)}/exports`);
