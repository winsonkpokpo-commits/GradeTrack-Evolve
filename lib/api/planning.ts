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
  /** Page de GradeTrack où faire la séance. */
  lien: string;
  /** Séance manquée dont celle-ci prend la place. */
  remplace: string | null;
};

export type Rythme = "leger" | "normal" | "intense";

export type Proposition = {
  date_debut: string;
  date_fin: string;
  /** Vrai si l'élève n'a indiqué aucun moment libre. */
  creneaux_supposes: boolean;
  seances: SeanceProposee[];
  /** Travaux sans moment libre avant leur échéance. */
  sans_place: string[];
  /** Selon les sept derniers jours : semaine allégée, ou une révision de plus. */
  ajustement: "allege" | "renforce" | null;
  seances_faites: number;
  seances_prevues: number;
};

export const fetchProposition = (rythme: Rythme): Promise<Proposition> => appelApi(`/planning/proposition?rythme=${rythme}`);

export const validerPlanning = (seances: SeanceProposee[]): Promise<PlanEtude> =>
  appelApi("/planning", {
    method: "POST",
    body: JSON.stringify({
      seances: seances.map(({ titre, objectif, date_session, heure_debut, heure_fin, lien, remplace }) => ({
        titre,
        objectif,
        date_session,
        heure_debut,
        heure_fin,
        lien,
        remplace,
      })),
    }),
  });

/** Eureka écrit les étapes de chaque séance. Compte pour une demande du jour. */
export const detaillerPlanning = (planId: string): Promise<Seance[]> =>
  appelApi(`/planning/${encodeURIComponent(planId)}/etapes`, { method: "POST" });
