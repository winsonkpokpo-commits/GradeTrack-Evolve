import { appelApi } from "@/lib/api/client";

type Message = {
  id: string;
  texte: string;
  le: string;
  auteur: string | null;
  du_personnel: boolean;
  de_moi: boolean;
  /** Un élève ne reçoit un message masqué que s'il en est l'auteur. */
  etat: "visible" | "verification" | "retire";
};
export type ReponseEntraide = Message & { utile: boolean; confirmee: boolean; nouvelle: boolean };
export type QuestionEntraide = Message & {
  classe_id: string;
  matiere: string;
  peut_confirmer: boolean;
  reponses: ReponseEntraide[];
};
export type Entraide = {
  adulte: boolean;
  classes: { id: string; nom: string; ouverte: boolean; matieres: { id: string; nom: string }[] }[];
  questions: QuestionEntraide[];
};
export type ResumeEntraide = {
  ouverte: boolean;
  nouvelles_reponses: number;
  attendent: number;
  a_verifier: Record<string, number>;
};

const e = encodeURIComponent;
const poster = (chemin: string, corps?: unknown) =>
  appelApi<void>(chemin, { method: "POST", ...(corps ? { body: JSON.stringify(corps) } : {}) });
const marquer = (chemin: string, oui: boolean) => appelApi<void>(chemin, { method: "PUT", body: JSON.stringify({ oui }) });

/** Lire marque comme vues les réponses reçues. Sans classe : celles de l'élève connecté. */
export const fetchEntraide = (classeId?: string) =>
  appelApi<Entraide>(classeId ? `/entraide?classe_id=${e(classeId)}` : "/entraide");
export const fetchResumeEntraide = () => appelApi<ResumeEntraide>("/entraide/resume");
export const demanderEntraide = (classe_id: string, matiere_id: string, texte: string) =>
  poster("/entraide/questions", { classe_id, matiere_id, texte });
export const repondreEntraide = (questionId: string, texte: string) =>
  poster(`/entraide/questions/${e(questionId)}/reponses`, { texte });
export const marquerUtile = (id: string, oui: boolean) => marquer(`/entraide/messages/${e(id)}/utile`, oui);
export const confirmerReponse = (id: string, oui: boolean) => marquer(`/entraide/messages/${e(id)}/confirmation`, oui);
export const signalerEntraide = (id: string) => poster(`/entraide/messages/${e(id)}/signalement`);
export const retirerEntraide = (id: string) => poster(`/entraide/messages/${e(id)}/retrait`);
export const garderEntraide = (id: string) => poster(`/entraide/messages/${e(id)}/maintien`);
