import { appelApi } from "@/lib/api/client";
import type { BilanExercice } from "@/lib/api/etude";

/** Du plus guidé au plus exigeant. */
export const NIVEAUX_EXERCICE = ["bases", "consolider", "approfondir"] as const;
export type NiveauExercice = (typeof NIVEAUX_EXERCICE)[number];
type ParNiveau<T> = Record<NiveauExercice, T>;

export type QuestionVue = { enonce: string; indices: string[]; corrige: string; reponse: string };
export type QuestionClasse = QuestionVue & {
  /** false : Eureka n'a pas retrouvé ce résultat ; null : écrite ou reprise par le professeur. */
  confirmee: boolean | null;
};
type Version<Q> = { enonce: string; questions: Q[] };
export type VersionClasse = Version<QuestionClasse>;
export type NiveauxClasse = ParNiveau<VersionClasse>;
export type Bilans = Partial<ParNiveau<BilanExercice>>;

export type SaisieExercice = { matiere_id: string; titre: string; niveaux: NiveauxClasse };

export type ExerciceResume = {
  id: string;
  matiere_id: string;
  matiere: string;
  titre: string;
  /** null : brouillon. */
  publie_le: string | null;
  modifiable: boolean;
  nb_eleves: number;
  nb_faits: number;
};

export type ExerciceClasse = Omit<ExerciceResume, "nb_eleves" | "nb_faits"> & {
  niveaux: NiveauxClasse;
  eleves: { eleve_id: string; nom: string | null; prenom: string | null; bilans: Bilans }[];
};

export type MonExercice = { id: string; matiere: string; titre: string; publie_le: string; bilans: Bilans };

export type MonExerciceOuvert = {
  id: string;
  matiere: string;
  titre: string;
  niveaux: ParNiveau<Version<QuestionVue>>;
  bilans: Bilans;
  conseil: NiveauExercice;
  /** null : aucune note encore. */
  raison: string | null;
};

const e = encodeURIComponent;
const envoyer = <T>(chemin: string, method: string, corps?: unknown) =>
  appelApi<T>(chemin, { method, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });

export const fetchExercicesClasse = (classeId: string) => appelApi<ExerciceResume[]>(`/classes/${e(classeId)}/exercices`);

/** Écrit par Eureka depuis le cours, et renvoyé au professeur : rien n'est enregistré. */
export const proposerExercice = (classeId: string, matiere_id: string, cours: string) =>
  envoyer<{ titre: string; niveaux: NiveauxClasse; restantes: number }>(
    `/classes/${e(classeId)}/exercices/proposition`,
    "POST",
    { matiere_id, cours },
  );

export const enregistrerExercice = (classeId: string, exerciceId: string | null, saisie: SaisieExercice) =>
  envoyer<{ id: string }>(
    `/classes/${e(classeId)}/exercices${exerciceId ? `/${e(exerciceId)}` : ""}`,
    exerciceId ? "PUT" : "POST",
    saisie,
  );

export const fetchExerciceClasse = (id: string) => appelApi<ExerciceClasse>(`/exercices-classe/${e(id)}`);
export const envoyerExercice = (id: string) => envoyer<void>(`/exercices-classe/${e(id)}/envoi`, "POST");
export const supprimerExerciceClasse = (id: string) => envoyer<void>(`/exercices-classe/${e(id)}`, "DELETE");

export const fetchMesExercices = () => appelApi<MonExercice[]>("/mes-exercices");
export const ouvrirExercice = (id: string) => appelApi<MonExerciceOuvert>(`/mes-exercices/${e(id)}`);
export const noterMonExercice = (id: string, niveau: NiveauExercice, bilan: BilanExercice) =>
  envoyer<void>(`/mes-exercices/${e(id)}/bilan`, "PUT", { niveau, bilan });
