import { appelApi } from "@/lib/api/client";

export type Fiche = {
  id: string;
  carnet_id: string;
  recto: string;
  verso: string;
  passage_id: string | null;
  boite: number;
  prochaine_revision: string;
  nb_revisions: number;
  nb_reussites: number;
  origine?: Origine;
  created_at: string | null;
};

export type FicheAReviser = {
  id: string;
  carnet_id: string;
  carnet_titre: string;
  recto: string;
  verso: string;
  passage_id: string | null;
  boite: number;
  prochaine_revision: string;
};

export type RevisionsDuJour = { nombre: number; fiches: FicheAReviser[] };

export type ResultatRevision = "su" | "rate";

export type TypeQuestion = "qcm" | "vrai_faux" | "reponse_courte";

export type Origine = "eleve" | "ia";

export type Question = {
  id: string;
  carnet_id: string;
  type: TypeQuestion;
  enonce: string;
  choix: string[];
  reponses_acceptees: string[];
  explication: string | null;
  passage_id: string | null;
  origine?: Origine;
};

export type QuestionQuiz = Pick<Question, "id" | "type" | "enonce" | "choix">;

export type CorrectionQuestion = {
  question_id: string;
  correcte: boolean;
  reponse_donnee: string;
  reponse_attendue: string;
  explication: string | null;
  passage_id: string | null;
};

export type ResultatQuiz = {
  nb_questions: number;
  nb_correctes: number;
  corrections: CorrectionQuestion[];
  /** Questions ratées ajoutées automatiquement aux fiches à réviser. */
  fiches_creees?: number;
};

export type PointFaible = {
  fiche_id: string;
  recto: string;
  nb_revisions: number;
  nb_echecs: number;
  passage_id: string | null;
  source_id: string | null;
  source_titre: string | null;
};

export type Tentative = {
  id: string;
  nb_questions: number;
  nb_correctes: number;
  created_at: string | null;
};

const carnet = (carnetId: string) => `/carnets/${encodeURIComponent(carnetId)}`;

export function fetchFiches(carnetId: string): Promise<Fiche[]> {
  return appelApi(`${carnet(carnetId)}/fiches`);
}

export function creerFiche(
  carnetId: string,
  donnees: { recto: string; verso: string; passage_id?: string | null },
): Promise<Fiche> {
  return appelApi(`${carnet(carnetId)}/fiches`, { method: "POST", body: JSON.stringify(donnees) });
}

export function supprimerFiche(carnetId: string, ficheId: string): Promise<void> {
  return appelApi(`${carnet(carnetId)}/fiches/${encodeURIComponent(ficheId)}`, { method: "DELETE" });
}

export function fetchRevisions(carnetId?: string): Promise<RevisionsDuJour> {
  return appelApi(carnetId ? `/revisions?carnet_id=${encodeURIComponent(carnetId)}` : "/revisions");
}

export function reviserFiche(
  ficheId: string,
  resultat: ResultatRevision,
): Promise<{ boite: number; prochaine_revision: string }> {
  return appelApi(`/fiches/${encodeURIComponent(ficheId)}/revision`, {
    method: "POST",
    body: JSON.stringify({ resultat }),
  });
}

export function fetchQuestions(carnetId: string): Promise<Question[]> {
  return appelApi(`${carnet(carnetId)}/questions`);
}

export function creerQuestion(
  carnetId: string,
  donnees: {
    type: TypeQuestion;
    enonce: string;
    choix: string[];
    reponses_acceptees: string[];
    explication?: string | null;
  },
): Promise<Question> {
  return appelApi(`${carnet(carnetId)}/questions`, { method: "POST", body: JSON.stringify(donnees) });
}

export function supprimerQuestion(carnetId: string, questionId: string): Promise<void> {
  return appelApi(`${carnet(carnetId)}/questions/${encodeURIComponent(questionId)}`, {
    method: "DELETE",
  });
}

export function fetchQuiz(carnetId: string): Promise<QuestionQuiz[]> {
  return appelApi(`${carnet(carnetId)}/quiz`);
}

export function corrigerQuiz(
  carnetId: string,
  reponses: { question_id: string; reponse: string }[],
): Promise<ResultatQuiz> {
  return appelApi(`${carnet(carnetId)}/quiz/corriger`, {
    method: "POST",
    body: JSON.stringify({ reponses }),
  });
}

export function fetchPointsFaibles(carnetId: string): Promise<PointFaible[]> {
  return appelApi(`${carnet(carnetId)}/points-faibles`);
}

export function fetchTentatives(carnetId: string): Promise<Tentative[]> {
  return appelApi(`${carnet(carnetId)}/tentatives`);
}

export type Generation = { nb_fiches: number; nb_questions: number; generations_restantes: number };

/** Fiches et questions créées par l'IA à partir d'une source du carnet. */
export function genererDepuisSource(carnetId: string, sourceId: string): Promise<Generation> {
  return appelApi(`${carnet(carnetId)}/sources/${encodeURIComponent(sourceId)}/generer`, { method: "POST" });
}

export type GuideCours = {
  source_id: string;
  resume: string;
  points: { texte: string; passage_id: string | null }[];
  termes: { terme: string; definition: string; passage_id: string | null }[];
  questions: string[];
  /** Cours trop long : l'IA en a lu des extraits répartis du début à la fin. */
  partiel: boolean;
};

/** L'essentiel déjà préparé des sources du carnet (aucun appel à l'IA). */
export function fetchGuides(carnetId: string): Promise<GuideCours[]> {
  return appelApi(`${carnet(carnetId)}/guides`);
}

/** Résumé, points clés, mots et questions d'une source, préparés par l'IA puis enregistrés. */
export function genererGuide(carnetId: string, sourceId: string): Promise<GuideCours> {
  return appelApi(`${carnet(carnetId)}/sources/${encodeURIComponent(sourceId)}/guide`, { method: "POST" });
}

export type NotionCarte = {
  titre: string;
  explication: string;
  /** LaTeX sans délimiteurs. */
  formule?: string | null;
  passage_id: string | null;
};
export type BrancheCarte = { titre: string; notions: NotionCarte[] };
export type CarteMentale = { source_id: string; branches: BrancheCarte[]; partiel: boolean };

/** Les cartes mentales déjà préparées des sources du carnet (aucun appel à l'IA). */
export function fetchCartes(carnetId: string): Promise<CarteMentale[]> {
  return appelApi(`${carnet(carnetId)}/cartes`);
}

/** Carte mentale d'une source, préparée par l'IA puis enregistrée. */
export function genererCarte(carnetId: string, sourceId: string): Promise<CarteMentale> {
  return appelApi(`${carnet(carnetId)}/sources/${encodeURIComponent(sourceId)}/carte`, { method: "POST" });
}

export type EtapeLecon = {
  titre: string;
  rappel: string;
  exemple: string;
  enonce: string;
  choix: string[];
  /** Numéro du bon choix, à partir de 1. */
  bonne: number;
  explication: string;
};
export type LeconCours = {
  source_id: string;
  etapes: EtapeLecon[];
  partiel: boolean;
  /** Étapes réussies du premier coup ; null : pas encore faite. */
  bonnes: number | null;
};

const lecon = (carnetId: string, sourceId: string) => `${carnet(carnetId)}/sources/${encodeURIComponent(sourceId)}/lecon`;

/** Les leçons pas à pas déjà préparées des sources du carnet (aucun appel à l'IA). */
export const fetchLecons = (carnetId: string) => appelApi<LeconCours[]>(`${carnet(carnetId)}/lecons`);
/** Écrite et vérifiée par l'IA, puis enregistrée. */
export const genererLecon = (carnetId: string, sourceId: string) =>
  appelApi<LeconCours>(lecon(carnetId, sourceId), { method: "POST" });
export const noterLecon = (carnetId: string, sourceId: string, bonnes: number) =>
  appelApi<void>(`${lecon(carnetId, sourceId)}/resultat`, { method: "PUT", body: JSON.stringify({ bonnes }) });

export type Citation = {
  numero: number;
  passage_id: string;
  source_id: string;
  source_titre: string;
  ordre: number;
};

export type ReponseCarnet = {
  trouve: boolean;
  /** Texte où `[n]` renvoie à la citation de numéro n. */
  reponse: string;
  citations: Citation[];
  /** L'IA a posé une question à l'élève et attend sa réponse. */
  interroge?: boolean;
  utilisations_restantes: number | null;
};

export type EchangePrecedent = { question: string; reponse: string; passage_ids: string[] };

/** Question libre au carnet : l'IA répond à partir des seules sources, en les citant. */
export function demanderAuCarnet(
  carnetId: string,
  question: string,
  historique: EchangePrecedent[] = [],
): Promise<ReponseCarnet> {
  return appelApi(`${carnet(carnetId)}/demander`, {
    method: "POST",
    body: JSON.stringify({ question, historique }),
  });
}

/** Découpe une réponse en texte et renvois `[n]` vers les citations connues. */
export function segmentsReponse(
  texte: string,
  citations: Citation[],
): ({ texte: string } | { citation: Citation })[] {
  const parNumero = new Map(citations.map((c) => [c.numero, c]));
  const segments: ({ texte: string } | { citation: Citation })[] = [];
  let debut = 0;
  for (const m of texte.matchAll(/\[(\d{1,3})\]/g)) {
    const citation = parNumero.get(Number(m[1]));
    if (!citation) continue;
    if (m.index > debut) segments.push({ texte: texte.slice(debut, m.index) });
    segments.push({ citation });
    debut = m.index + m[0].length;
  }
  if (debut < texte.length) segments.push({ texte: texte.slice(debut) });
  return segments;
}

/** Explication d'une erreur de quiz par l'IA, tirée du cours et citée. */
export function expliquerErreur(
  carnetId: string,
  questionId: string,
  reponseDonnee: string,
): Promise<ReponseCarnet> {
  return appelApi(`${carnet(carnetId)}/questions/${encodeURIComponent(questionId)}/expliquer`, {
    method: "POST",
    body: JSON.stringify({ reponse_donnee: reponseDonnee.slice(0, 300) }),
  });
}

export type Entrainement = { questions: QuestionQuiz[]; utilisations_restantes: number };

/** Nouvelles questions de l'IA sur ces questions ratées, sinon sur les points faibles du carnet. */
export function lancerEntrainement(carnetId: string, questionIds: string[] = []): Promise<Entrainement> {
  return appelApi(`${carnet(carnetId)}/entrainement`, {
    method: "POST",
    body: JSON.stringify({ question_ids: questionIds }),
  });
}

export type BilanExercice = "reussi" | "a_refaire";

export type Exercice = {
  id: string;
  source_id: string;
  niveau: "bases" | "consolider" | "approfondir";
  titre: string;
  enonce: string;
  questions: {
    enonce: string;
    /** Du plus léger au plus précis. */
    indices: string[];
    corrige: string;
    reponse: string;
    passage_id: string | null;
  }[];
  bilan: BilanExercice | null;
  created_at: string | null;
};

export type CorrectionExercice = {
  /** Une remarque par question, dans l'ordre. */
  questions: { verdict: "juste" | "presque" | "faux" | "absente"; remarque: string }[];
  bilan: BilanExercice;
  utilisations_restantes: number;
};

/** Les exercices déjà créés du carnet, du plus récent au plus ancien (aucun appel à l'IA). */
export function fetchExercices(carnetId: string): Promise<Exercice[]> {
  return appelApi(`${carnet(carnetId)}/exercices`);
}

/** Exercices écrits puis vérifiés par l'IA depuis une source ; ils sont enregistrés. */
export function creerExercices(carnetId: string, sourceId: string): Promise<{ exercices: Exercice[] }> {
  return appelApi(`${carnet(carnetId)}/sources/${encodeURIComponent(sourceId)}/exercices`, { method: "POST" });
}

const exercice = (id: string) => `/exercices/${encodeURIComponent(id)}`;

export function noterExercice(id: string, bilan: BilanExercice): Promise<Exercice> {
  return appelApi(`${exercice(id)}/bilan`, { method: "PUT", body: JSON.stringify({ bilan }) });
}

/** Compare la réponse de l'élève au corrigé ; elle n'est pas enregistrée. */
export function corrigerExercice(id: string, reponse: string): Promise<CorrectionExercice> {
  return appelApi(`${exercice(id)}/corriger`, { method: "POST", body: JSON.stringify({ reponse }) });
}

export function supprimerExercice(id: string): Promise<void> {
  return appelApi(exercice(id), { method: "DELETE" });
}
