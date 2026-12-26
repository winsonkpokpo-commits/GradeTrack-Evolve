import { appelApi } from "@/lib/api/client";

/** `matiere_nom` absente : l'examen porte sur toutes les matières. */
export type Examen = { id: string; titre: string; date_examen: string; matiere_nom: string | null };

export const fetchExamens = (): Promise<Examen[]> => appelApi("/examens");

export const noterExamen = (donnees: { titre: string; date_examen: string; matiere_id: string | null }): Promise<Examen> =>
  appelApi("/examens", { method: "POST", body: JSON.stringify(donnees) });

export const retirerExamen = (id: string): Promise<void> =>
  appelApi(`/examens/${encodeURIComponent(id)}`, { method: "DELETE" });
