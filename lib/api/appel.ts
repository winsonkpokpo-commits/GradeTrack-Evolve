import { appelApi } from "@/lib/api/client";

export type StatutAbsence = "absent" | "retard";

export type SeanceAppel = {
  matiere_id: string;
  matiere: string;
  /** « 08:00 » */
  heure_debut: string;
  heure_fin: string;
  /** null : l'appel n'est pas encore fait. */
  appel_id: string | null;
  auteur: string | null;
  modifiable: boolean;
  absences: { inscription_id: string; statut: StatutAbsence; justifie: boolean }[];
};

export type AppelJour = {
  /** Faux : date future, trop ancienne, ou période close. */
  ouvert: boolean;
  /** Matières dont le compte connecté peut faire l'appel. */
  matieres: { matiere_id: string; nom: string }[];
  eleves: { inscription_id: string; nom: string | null; prenom: string | null }[];
  seances: SeanceAppel[];
};

export type AppelSaisie = {
  matiere_id: string;
  jour: string;
  heure_debut: string;
  heure_fin: string;
  /** Absents et retards seulement ; vide : tous présents. */
  absences: { inscription_id: string; statut: StatutAbsence }[];
};

export type AbsenceFamille = {
  jour: string;
  heure_debut: string;
  heure_fin: string;
  matiere: string;
  classe: string;
  statut: StatutAbsence;
  justifie: boolean;
  motif: string | null;
};

export type Absence = AbsenceFamille & {
  appel_id: string;
  inscription_id: string;
  nom: string | null;
  prenom: string | null;
  classe_id: string;
};

const e = encodeURIComponent;

export async function fetchAppel(classeId: string, jour: string): Promise<AppelJour> {
  return appelApi(`/classes/${e(classeId)}/appel?jour=${e(jour)}`);
}

export async function enregistrerAppel(classeId: string, saisie: AppelSaisie): Promise<{ id: string }> {
  return appelApi(`/classes/${e(classeId)}/appel`, { method: "PUT", body: JSON.stringify(saisie) });
}

export async function supprimerAppel(appelId: string): Promise<void> {
  await appelApi<void>(`/appels/${e(appelId)}`, { method: "DELETE" });
}

export async function fetchAbsencesEcole(etablissementId: string, du: string, au: string): Promise<Absence[]> {
  return appelApi(`/etablissements/${e(etablissementId)}/absences?du=${e(du)}&au=${e(au)}`);
}

export async function justifierAbsences(absences: Absence[], justifie: boolean, motif: string | null): Promise<void> {
  await appelApi<void>("/absences/justification", {
    method: "PUT",
    body: JSON.stringify({
      absences: absences.map(({ appel_id, inscription_id }) => ({ appel_id, inscription_id })),
      justifie,
      motif,
    }),
  });
}

/** Absences de l'élève connecté ou, avec `eleveId`, d'un enfant suivi. */
export async function fetchMesAbsences(eleveId?: string): Promise<AbsenceFamille[]> {
  return appelApi(`/mes-absences${eleveId ? `?eleve_id=${e(eleveId)}` : ""}`);
}
