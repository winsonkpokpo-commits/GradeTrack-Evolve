import { appelApi } from "@/lib/api/client";
import type { StatutNote, TypeEvaluation } from "@/lib/api/evaluations";

type Element = { eleve_id: string; prenom: string | null; le: string };

export type Nouveaute = Element &
  (
    | {
        type: "note";
        matiere: string;
        evaluation: TypeEvaluation;
        titre: string;
        statut: StatutNote;
        valeur: number | null;
        bareme: number;
        corrigee: boolean;
      }
    | { type: "absence"; jour: string; justifie: boolean; absences: number; retards: number; matieres: string[] }
    | { type: "travail"; matiere: string; travail: string; a_rendre_le: string }
    | { type: "quiz"; matiere: string; titre: string }
    | { type: "cours"; matiere: string; titre: string }
    | { type: "exercice"; matiere: string; titre: string }
    | { type: "rattrapage"; matiere: string; titre: string }
    | { type: "annonce"; titre: string; message: string; etablissement: string }
    | { type: "bulletin"; periode: string | null; moyenne: number | null; rang: number | null; ex_aequo: boolean | null }
  );

export type FilNouveautes = {
  /** null : première visite. */
  lu_le: string | null;
  maintenant: string;
  nouveautes: Nouveaute[];
};

export async function fetchNouveautes(): Promise<FilNouveautes> {
  return appelApi("/nouveautes");
}

/** `jusqua` : l'heure `maintenant` du fil affiché. Ce qui arrive ensuite reste nouveau. */
export async function marquerNouveautesLues(jusqua: string): Promise<void> {
  await appelApi<void>("/nouveautes/lecture", { method: "PUT", body: JSON.stringify({ jusqua }) });
}

/** Travail envoyé par les professeurs et pas encore fait. */
export type Travaux = { exercices: number; quiz: number; rattrapages: number };

export const fetchTravaux = () => appelApi<Travaux>("/nouveautes/a-faire");
