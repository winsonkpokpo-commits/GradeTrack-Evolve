import { appelApi } from "@/lib/api/client";

export type EleveASurveiller = {
  eleve_id: string;
  nom: string | null;
  prenom: string | null;
  classe_id: string;
  classe: string;
  urgent: boolean;
  /** Notes des 90 derniers jours ; null avec moins de 3 notes. */
  moyenne: number | null;
  baisses: { matiere: string; avant: number; apres: number }[];
  faibles: { matiere: string; moyenne: number }[];
  /** 30 derniers jours. */
  absences: number;
  non_justifiees: number;
  /** 60 derniers jours. */
  evaluations_manquees: number;
  /** Les 8 dernières, de la plus ancienne à la plus récente, sur 20. */
  notes: { jour: string; matiere: string; valeur: number }[];
};

export type QuestionSaisie = {
  enonce: string;
  choix: string[];
  /** Numéro du bon choix, à partir de 1. */
  bonne: number;
  explication: string | null;
};

export type SaisieQuiz = { matiere_id: string; titre: string; questions: QuestionSaisie[] };

export type QuizResume = {
  id: string;
  matiere_id: string;
  matiere: string;
  titre: string;
  /** null : brouillon. */
  publie_le: string | null;
  modifiable: boolean;
  nb_questions: number;
  nb_eleves: number;
  nb_copies: number;
  /** Pourcentage de bonnes réponses. */
  reussite: number | null;
};

export type QuestionResultat = QuestionSaisie & {
  id: string;
  nb_reponses: number;
  /** Nombre d'élèves pour chaque choix. */
  repartition: number[];
};

export type QuizDetail = {
  id: string;
  matiere_id: string;
  matiere: string;
  titre: string;
  publie_le: string | null;
  modifiable: boolean;
  questions: QuestionResultat[];
  eleves: { eleve_id: string; nom: string | null; prenom: string | null; bonnes: number | null }[];
};

export type MonQuiz = {
  id: string;
  matiere: string;
  titre: string;
  publie_le: string;
  nb_questions: number;
  /** null : pas encore fait. */
  bonnes: number | null;
};

export type Copie = {
  id: string;
  matiere: string;
  titre: string;
  bonnes: number | null;
  /** Les corrections n'arrivent qu'une fois le quiz rendu. */
  questions: {
    id: string;
    enonce: string;
    choix: string[];
    bonne: number | null;
    explication: string | null;
    reponse: number | null;
  }[];
};

const e = encodeURIComponent;
const envoyer = <T>(chemin: string, method: string, corps?: unknown) =>
  appelApi<T>(chemin, { method, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });

export const fetchASurveiller = (cible: { classeId: string } | { etablissementId: string }) =>
  appelApi<EleveASurveiller[]>(
    "classeId" in cible
      ? `/classes/${e(cible.classeId)}/a-surveiller`
      : `/etablissements/${e(cible.etablissementId)}/a-surveiller`,
  );

export const fetchQuizClasse = (classeId: string) => appelApi<QuizResume[]>(`/classes/${e(classeId)}/quiz`);

export const proposerQuestions = (classeId: string, matiere_id: string, cours: string) =>
  envoyer<{ questions: QuestionSaisie[]; restantes: number }>(`/classes/${e(classeId)}/quiz/proposition`, "POST", {
    matiere_id,
    cours,
  });

export const enregistrerQuiz = (classeId: string, quizId: string | null, saisie: SaisieQuiz) =>
  envoyer<{ id: string }>(
    `/classes/${e(classeId)}/quiz${quizId ? `/${e(quizId)}` : ""}`,
    quizId ? "PUT" : "POST",
    saisie,
  );

export const fetchQuiz = (quizId: string) => appelApi<QuizDetail>(`/quiz-classe/${e(quizId)}`);
export const envoyerQuiz = (quizId: string) => envoyer<void>(`/quiz-classe/${e(quizId)}/envoi`, "POST");
export const supprimerQuiz = (quizId: string) => envoyer<void>(`/quiz-classe/${e(quizId)}`, "DELETE");

/** Quiz de l'élève connecté ou, avec `eleveId`, d'un enfant suivi. */
export const fetchMesQuiz = (eleveId?: string) =>
  appelApi<MonQuiz[]>(`/mes-quiz${eleveId ? `?eleve_id=${e(eleveId)}` : ""}`);
export const ouvrirQuiz = (quizId: string) => appelApi<Copie>(`/mes-quiz/${e(quizId)}`);
export const rendreQuiz = (quizId: string, reponses: { question_id: string; choix: number }[]) =>
  envoyer<Copie>(`/mes-quiz/${e(quizId)}/copie`, "POST", { reponses });
