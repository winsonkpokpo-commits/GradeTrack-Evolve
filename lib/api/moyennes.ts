import { appelApi } from "@/lib/api/client";
import type { TypeEvaluation } from "@/lib/api/evaluations";

/** provisoire : valeur non définitive ; incomplete : pas de valeur ; dispense : rien à compter. */
export type EtatMoyenne = "complete" | "provisoire" | "incomplete" | "dispense";

export type PeriodeMoyennes = {
  rang: number;
  trimestre_id: string;
  nom: string;
  date_debut: string | null;
  date_fin: string | null;
};

export type MatiereMoyennes = {
  matiere_id: string;
  nom: string;
  coefficient: number;
  moyenne: number | null;
  min: number | null;
  max: number | null;
  nb_eleves: number;
  nb_sous_moyenne: number;
};

export type MoyenneMatiere = {
  matiere_id: string;
  /** Moyenne des interrogations. Vide, comme les deux suivants, pour l'année entière. */
  interrogations: number | null;
  devoirs: number[];
  composition: number | null;
  moyenne: number | null;
  rang: number | null;
  ex_aequo: boolean;
  etat: EtatMoyenne;
};

export type MoyenneEleve = {
  eleve_id: string;
  nom: string | null;
  prenom: string | null;
  moyenne: number | null;
  rang: number | null;
  ex_aequo: boolean;
  etat: EtatMoyenne;
  matieres: MoyenneMatiere[];
};

export type AnomalieMoyenne = {
  rang: number;
  matiere_id: string;
  matiere: string;
  /** « note » : la conduite n'a besoin que d'une seule note. */
  manque: (TypeEvaluation | "note")[];
  eleves_sans_saisie: number;
};

export type MoyennesClasse = {
  calendrier: "trimestre" | "semestre";
  periodes: PeriodeMoyennes[];
  matieres: MatiereMoyennes[];
  /** Dans l'ordre du classement, puis les élèves sans moyenne. */
  eleves: MoyenneEleve[];
  anomalies: AnomalieMoyenne[];
  /** Notes saisies avant les évaluations : elles ne comptent pas. */
  notes_isolees: number;
};

/** `rang` nul : l'année. */
export async function fetchMoyennesClasse(classeId: string, rang: number | null): Promise<MoyennesClasse> {
  return appelApi(`/classes/${encodeURIComponent(classeId)}/moyennes${rang ? `?periode=${rang}` : ""}`);
}
