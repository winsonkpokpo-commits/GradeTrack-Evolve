import { appelApi } from "@/lib/api/client";

/** Un rappel, un exemple, puis une question corrigée tout de suite. */
export type EtapeVue = {
  /** La question ratée du quiz. */
  question_id: string;
  rappel: string;
  exemple: string;
  enonce: string;
  choix: string[];
  /** Numéro du bon choix, à partir de 1. */
  bonne: number;
  explication: string;
};
export type Etape = EtapeVue & {
  /** false : Eureka n'a pas retrouvé cette réponse ; null : reprise par le professeur. */
  confirmee: boolean | null;
};

export type Rattrapage = {
  etapes: Etape[];
  /** null : brouillon. */
  publie_le: string | null;
  modifiable: boolean;
  /** Seulement les élèves qui ont quelque chose à reprendre. */
  eleves: {
    eleve_id: string;
    nom: string | null;
    prenom: string | null;
    a_reprendre: number;
    /** null : pas encore fait. */
    bonnes: number | null;
    total: number | null;
  }[];
};

export type MonRattrapage = {
  id: string;
  matiere: string;
  titre: string;
  nb_etapes: number;
  bonnes: number | null;
  total: number | null;
};

const e = encodeURIComponent;
const seance = (quizId: string) => `/quiz-classe/${e(quizId)}/rattrapage`;

/** Écrit par Eureka, et renvoyé au professeur : rien n'est enregistré. */
export const proposerRattrapage = (classeId: string, quizId: string) =>
  appelApi<{ etapes: Etape[]; restantes: number }>(`/classes/${e(classeId)}/quiz/${e(quizId)}/rattrapage/proposition`, {
    method: "POST",
  });
export const fetchRattrapage = (quizId: string) => appelApi<Rattrapage | null>(seance(quizId));
export const enregistrerRattrapage = (quizId: string, etapes: Etape[]) =>
  appelApi<void>(seance(quizId), { method: "PUT", body: JSON.stringify({ etapes }) });
export const envoyerRattrapage = (quizId: string) => appelApi<void>(`${seance(quizId)}/envoi`, { method: "POST" });
export const supprimerRattrapage = (quizId: string) => appelApi<void>(seance(quizId), { method: "DELETE" });

export const fetchMesRattrapages = () => appelApi<MonRattrapage[]>("/mes-rattrapages");
export const ouvrirRattrapage = (id: string) =>
  appelApi<{ id: string; matiere: string; titre: string; etapes: EtapeVue[] }>(`/mes-rattrapages/${e(id)}`);
export const rendreRattrapage = (id: string, reponses: { question_id: string; choix: number }[]) =>
  appelApi<{ bonnes: number; total: number }>(`/mes-rattrapages/${e(id)}/passage`, {
    method: "POST",
    body: JSON.stringify({ reponses }),
  });
