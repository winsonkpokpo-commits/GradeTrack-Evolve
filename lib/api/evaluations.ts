import { appelApi } from "@/lib/api/client";

export type TypeEvaluation = "interrogation" | "devoir" | "composition";
export type StatutNote = "note" | "absent" | "dispense";

export type Evaluation = {
  id: string;
  matiere_id: string;
  matiere_nom: string;
  trimestre_id: string;
  trimestre_nom: string;
  type: TypeEvaluation;
  titre: string;
  date_evaluation: string;
  bareme: number;
  /** null : brouillon, invisible des élèves. */
  publiee_le: string | null;
  effectif: number;
  saisies: number;
  absents: number;
};

export type EvaluationSaisie = {
  trimestre_id: string;
  type: TypeEvaluation;
  titre: string | null;
  date_evaluation: string;
  bareme: number;
};

export type NoteEleve = {
  inscription_id: string;
  nom: string | null;
  prenom: string | null;
  statut: StatutNote | null;
  valeur: number | null;
};

export type SaisieNote = Pick<NoteEleve, "inscription_id" | "statut" | "valeur">;

export type ChangementNote = {
  id: number;
  cree_le: string;
  auteur: string | null;
  action: "publication" | "retrait" | "modification" | "note" | "suppression";
  evaluation: string;
  eleve: string | null;
  avant: string | null;
  apres: string | null;
};

const classe = (id: string) => `/classes/${encodeURIComponent(id)}`;
const base = (classeId: string, id: string) =>
  `${classe(classeId)}/evaluations/${encodeURIComponent(id)}`;

export const fetchEvaluations = (classeId: string): Promise<Evaluation[]> =>
  appelApi(`${classe(classeId)}/evaluations`);

export const creerEvaluation = (
  classeId: string,
  donnees: EvaluationSaisie & { matiere_id: string },
): Promise<{ id: string }> =>
  appelApi(`${classe(classeId)}/evaluations`, { method: "POST", body: JSON.stringify(donnees) });

export const modifierEvaluation = (
  classeId: string,
  id: string,
  donnees: EvaluationSaisie,
): Promise<void> => appelApi(base(classeId, id), { method: "PUT", body: JSON.stringify(donnees) });

export const supprimerEvaluation = (classeId: string, id: string): Promise<void> =>
  appelApi(base(classeId, id), { method: "DELETE" });

export const fetchNotesEvaluation = (classeId: string, id: string): Promise<NoteEleve[]> =>
  appelApi(`${base(classeId, id)}/notes`);

export const enregistrerNotes = (
  classeId: string,
  id: string,
  notes: SaisieNote[],
): Promise<void> =>
  appelApi(`${base(classeId, id)}/notes`, { method: "PUT", body: JSON.stringify({ notes }) });

export const publierEvaluation = (
  classeId: string,
  id: string,
  publier: boolean,
  absents = false,
): Promise<void> =>
  appelApi(`${base(classeId, id)}/publication`, {
    method: "PUT",
    body: JSON.stringify({ publier, absents }),
  });

export const fetchJournalNotes = (classeId: string): Promise<ChangementNote[]> =>
  appelApi(`${classe(classeId)}/journal-notes`);

export type ProfesseurMatiere = {
  matiere_id: string;
  matiere_nom: string;
  professeur_id: string | null;
  professeur_nom: string | null;
  /** Le compte connecté est ce professeur : lui seul modifie les notes. */
  a_moi: boolean;
};

export const fetchProfesseursMatieres = (classeId: string): Promise<ProfesseurMatiere[]> =>
  appelApi(`${classe(classeId)}/professeurs-matieres`);

export const attribuerMatieres = (
  classeId: string,
  attributions: Pick<ProfesseurMatiere, "matiere_id" | "professeur_id">[],
): Promise<void> =>
  appelApi(`${classe(classeId)}/professeurs-matieres`, {
    method: "PUT",
    body: JSON.stringify({ attributions }),
  });
