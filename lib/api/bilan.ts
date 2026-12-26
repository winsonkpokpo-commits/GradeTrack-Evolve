import { appelApi } from "@/lib/api/client";

export type PointBilan = {
  genre: "progres" | "point_fort" | "assidu" | "baisse" | "faible" | "absences" | "evaluations_manquees";
  matiere: string | null;
  /** Moyenne des notes plus anciennes, puis des deux dernières. */
  avant: number | null;
  apres: number | null;
  moyenne: number | null;
  nombre: number | null;
  non_justifiees: number | null;
};

export type ActionBilan = {
  genre:
    | "justifier" | "reprendre" | "seances" | "rattraper" | "travaux" | "envoyes" | "viser" | "feliciter" | "carnet"
    | "famille" | "professeur" | "soutien" | "justificatifs" | "rien"
    /** Sport, arts et conduite. */
    | "bouger" | "pratiquer" | "dialoguer" | "comprendre" | "ecouter";
  matiere: string | null;
  nombre: number | null;
  cible: number | null;
};

export type Bilan = {
  nom: string | null;
  prenom: string | null;
  classe: string | null;
  etablissement: string | null;
  jour: string;
  verdict: "progres" | "stable" | "partage" | "attention" | "depart";
  va_bien: PointBilan[];
  attention: PointBilan[];
  maison: ActionBilan[];
  /** Vide pour les parents. */
  ecole: ActionBilan[];
};

const e = encodeURIComponent;

export const fetchBilanEnfant = (eleveId: string) => appelApi<Bilan>(`/suivi/enfants/${e(eleveId)}/bilan`);
export const fetchBilanClasse = (classeId: string, eleveId: string) =>
  appelApi<Bilan>(`/classes/${e(classeId)}/eleves/${e(eleveId)}/bilan`);
