import { appelApi } from "@/lib/api/client";

export type TypePeriode =
  | "journalier"
  | "hebdomadaire"
  | "mensuel"
  | "semestriel"
  | "personnalise";

export type TypeRecurrence = "hebdomadaire" | "ponctuelle";
export type StatutSeance = "prevue" | "terminee" | "annulee";

export type Disponibilite = {
  id: string;
  eleve_id: string;
  type_recurrence: TypeRecurrence;
  jour_semaine: number | null;
  date_disponible: string | null;
  heure_debut: string;
  heure_fin: string;
};

export type PlanEtude = {
  id: string;
  eleve_id: string;
  titre: string;
  type_periode: TypePeriode;
  date_debut: string;
  date_fin: string | null;
  contenu: string | null;
  statut: "actif" | "termine" | "archive";
};

export type Seance = {
  id: string;
  plan_etude_id: string;
  titre: string;
  objectif: string | null;
  date_session: string;
  heure_debut: string;
  heure_fin: string;
  statut: StatutSeance;
  /** Page de GradeTrack où faire la séance ; absente si l'élève l'a écrite lui-même. */
  lien?: string | null;
};

export type DisponibiliteCreate =
  | {
      type_recurrence: "hebdomadaire";
      jour_semaine: number;
      heure_debut: string;
      heure_fin: string;
    }
  | {
      type_recurrence: "ponctuelle";
      date_disponible: string;
      heure_debut: string;
      heure_fin: string;
    };

export type PlanEtudeCreate = {
  titre: string;
  type_periode: TypePeriode;
  date_debut: string;
  date_fin?: string;
  contenu?: string;
};

export type SeanceCreate = {
  titre: string;
  date_session: string;
  heure_debut: string;
  heure_fin: string;
  objectif?: string;
};

export async function getDisponibilites(): Promise<Disponibilite[]> {
  return appelApi("/disponibilites");
}

export async function createDisponibilite(
  donnees: DisponibiliteCreate,
): Promise<Disponibilite> {
  return appelApi("/disponibilites", {
    method: "POST",
    body: JSON.stringify(donnees),
  });
}

export async function deleteDisponibilite(id: string): Promise<void> {
  return appelApi(`/disponibilites/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getPlansEtude(): Promise<PlanEtude[]> {
  return appelApi("/plans-etude");
}

export async function createPlanEtude(
  donnees: PlanEtudeCreate,
): Promise<PlanEtude> {
  return appelApi("/plans-etude", {
    method: "POST",
    body: JSON.stringify(donnees),
  });
}

export async function getSeances(planId: string): Promise<Seance[]> {
  return appelApi(
    `/plans-etude/${encodeURIComponent(planId)}/seances`,
  );
}

export async function createSeance(
  planId: string,
  donnees: SeanceCreate,
): Promise<Seance> {
  return appelApi(`/plans-etude/${encodeURIComponent(planId)}/seances`, {
    method: "POST",
    body: JSON.stringify(donnees),
  });
}

export async function updateSeanceStatut(
  planId: string,
  seanceId: string,
  statut: StatutSeance,
): Promise<Seance> {
  return appelApi(
    `/plans-etude/${encodeURIComponent(planId)}/seances/${encodeURIComponent(seanceId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ statut }),
    },
  );
}
