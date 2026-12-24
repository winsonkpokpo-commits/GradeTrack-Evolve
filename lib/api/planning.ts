import { appelApi } from "@/lib/api/client";
import type { PlanEtude, Seance } from "@/lib/api/planification";

export type SeanceProposee = {
  matiere: string;
  titre: string;
  objectif: string;
  raison: string;
  date_session: string;
  heure_debut: string;
  heure_fin: string;
};

export type Proposition = {
  date_debut: string;
  date_fin: string;
  /** Vrai si l'élève n'a indiqué aucun moment libre. */
  creneaux_supposes: boolean;
  seances: SeanceProposee[];
  /** Travaux sans moment libre avant leur échéance. */
  sans_place: string[];
};

export const fetchProposition = (): Promise<Proposition> => appelApi("/planning/proposition");

export const validerPlanning = (seances: SeanceProposee[]): Promise<PlanEtude> =>
  appelApi("/planning", {
    method: "POST",
    body: JSON.stringify({
      seances: seances.map(({ titre, objectif, date_session, heure_debut, heure_fin }) => ({
        titre,
        objectif,
        date_session,
        heure_debut,
        heure_fin,
      })),
    }),
  });

/** Eureka écrit les étapes de chaque séance. Compte pour une demande du jour. */
export const detaillerPlanning = (planId: string): Promise<Seance[]> =>
  appelApi(`/planning/${encodeURIComponent(planId)}/etapes`, { method: "POST" });
