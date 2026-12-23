import { appelApi } from "@/lib/api/client";
import type { FonctionDirection } from "@/lib/ecole/direction";

export type InvitationScolaire = {
  id: string;
  etablissement_id: string;
  etablissement_nom: string;
  classe_id: string;
  classe_nom: string;
  email_invite: string;
  statut: string;
  expire_le: string;
  created_at: string;
};

export type ClasseScolaireGeree = {
  id: string;
  etablissement_id: string;
  etablissement_nom: string;
  nom: string;
  niveau: string;
  annee_scolaire: string | null;
  serie?: string | null;
  annee_close?: boolean;
};

export async function fetchInvitationsScolaires(): Promise<InvitationScolaire[]> {
  return appelApi<InvitationScolaire[]>("/classes/invitations");
}

export async function fetchClassesScolairesGerees(): Promise<
  ClasseScolaireGeree[]
> {
  return appelApi<ClasseScolaireGeree[]>("/classes/managed");
}

export async function creerInvitationScolaire(payload: {
  classe_id: string;
  email_invite: string;
  expire_le: string;
}): Promise<void> {
  await appelApi("/classes/invitations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function accepterInvitationScolaire(
  invitationId: string,
): Promise<void> {
  await appelApi(
    `/classes/invitations/${encodeURIComponent(invitationId)}/accept`,
    {
      method: "POST",
    },
  );
}

export async function annulerInvitationScolaire(
  invitationId: string,
): Promise<void> {
  await appelApi(
    `/classes/invitations/${encodeURIComponent(invitationId)}/cancel`,
    {
      method: "POST",
    },
  );
}

export type LiaisonScolaire = {
  id: string;
  etablissement_id: string;
  etablissement_nom: string;
  eleve_id: string;
  eleve_nom: string | null;
  eleve_prenom: string | null;
  classe_id: string | null;
  classe_nom: string | null;
  statut: string;
  date_debut: string | null;
  can_revoke: boolean;
  can_quit: boolean;
};

export async function fetchLiaisonsScolaires(): Promise<LiaisonScolaire[]> {
  return appelApi<LiaisonScolaire[]>("/classes/liaisons");
}

export async function revoquerLiaisonScolaire(
  liaisonId: string,
): Promise<void> {
  await appelApi(`/classes/liaisons/${encodeURIComponent(liaisonId)}/revoke`, {
    method: "POST",
  });
}

/** L'élève met fin à sa liaison : l'établissement perd l'accès, l'élève garde ses notes. */
export async function quitterLiaisonScolaire(liaisonId: string): Promise<void> {
  await appelApi(`/classes/liaisons/${encodeURIComponent(liaisonId)}/quitter`, {
    method: "POST",
  });
}

// -------------------------------------------------- Phase 7 : Gestion classe

export type EtablissementAdmin = {
  id: string;
  nom: string;
  ville: string;
  type_etablissement: string | null;
  pays?: string | null;
  departement?: string | null;
  commune?: string | null;
  calendrier?: "trimestre" | "semestre";
  /** Ma fonction dans cet établissement. */
  fonction?: FonctionDirection;
};

export type ProfilEtablissement = {
  nom: string;
  ville: string;
  type_etablissement: string;
  departement: string;
  commune: string;
  calendrier: "trimestre" | "semestre";
};

export type EleveClasse = {
  inscription_id: string;
  liaison_id: string;
  eleve_id: string;
  nom: string | null;
  prenom: string | null;
  email: string;
  date_debut: string | null;
};

export type MaquetteItem = {
  id: string;
  etablissement_id: string;
  classe_id: string;
  matiere_id: string;
  matiere_nom: string | null;
  coefficient: number;
  objectifs: string | null;
  annee_scolaire: string | null;
};

export type TrimestreClasse = {
  id: string;
  classe_id: string | null;
  nom: string;
  date_debut: string | null;
  date_fin: string | null;
};

export type EmploiDuTempsCreneau = {
  id: string;
  classe_id: string;
  matiere_id: string | null;
  matiere_nom: string | null;
  jour_semaine: number;
  heure_debut: string;
  heure_fin: string;
  salle: string | null;
};

export type EmploiDuTempsEleveCreneau = EmploiDuTempsCreneau & {
  etablissement_id: string;
  etablissement_nom: string;
  classe_nom: string;
};

export type NoteOfficielle = {
  id: string;
  eleve_id: string;
  inscription_id: string;
  matiere_id: string;
  trimestre_id: string | null;
  valeur: number;
  coefficient: number;
  date_evaluation: string;
  type_evaluation: string;
  commentaire: string | null;
  saisie_par_utilisateur_id: string | null;
};

export async function fetchEtablissementsAdmin(): Promise<
  EtablissementAdmin[]
> {
  return appelApi<EtablissementAdmin[]>("/classes/establishments/admin");
}

export async function creerClasseScolaire(payload: {
  etablissement_id: string;
  nom: string;
  niveau: string;
  serie?: string | null;
  annee_scolaire?: string | null;
  appliquer_modele?: boolean;
}): Promise<{ id: string; referentiel_prerempli: number }> {
  return appelApi("/classes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function modifierProfilEtablissement(
  etablissementId: string,
  profil: ProfilEtablissement,
): Promise<EtablissementAdmin> {
  return appelApi(`/classes/establishments/${encodeURIComponent(etablissementId)}/profil`, {
    method: "PUT",
    body: JSON.stringify(profil),
  });
}

export async function preremplirReferentiel(classeId: string): Promise<MaquetteItem[]> {
  return appelApi(`/classes/${encodeURIComponent(classeId)}/maquette/modele`, { method: "POST" });
}

export async function fetchElevesClasse(
  classeId: string,
): Promise<EleveClasse[]> {
  return appelApi<EleveClasse[]>(
    `/classes/${encodeURIComponent(classeId)}/eleves`,
  );
}

export type ResultatAjoutProfesseur = {
  /** « affecte » : membre de l'équipe ajouté ; « invite » : invitation à accepter. */
  resultat: "affecte" | "invite";
  professeur_id: string | null;
  invitation_id: string | null;
};

export async function affecterProfesseurClasse(
  classeId: string,
  payload: { email: string; specialite?: string | null },
): Promise<ResultatAjoutProfesseur> {
  return appelApi<ResultatAjoutProfesseur>(
    `/classes/${encodeURIComponent(classeId)}/professeurs`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchMaquetteClasse(
  classeId: string,
): Promise<MaquetteItem[]> {
  return appelApi<MaquetteItem[]>(
    `/classes/${encodeURIComponent(classeId)}/maquette`,
  );
}

export async function ajouterMatiereMaquette(
  classeId: string,
  payload: {
    matiere_id: string;
    coefficient: number;
    objectifs?: string | null;
  },
): Promise<MaquetteItem> {
  return appelApi<MaquetteItem>(
    `/classes/${encodeURIComponent(classeId)}/maquette`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function supprimerMatiereMaquette(
  classeId: string,
  itemId: string,
): Promise<void> {
  await appelApi(
    `/classes/${encodeURIComponent(classeId)}/maquette/${encodeURIComponent(itemId)}`,
    { method: "DELETE" },
  );
}

export async function fetchTrimestresClasse(
  classeId: string,
): Promise<TrimestreClasse[]> {
  return appelApi<TrimestreClasse[]>(
    `/classes/${encodeURIComponent(classeId)}/trimestres`,
  );
}

export async function creerTrimestreClasse(
  classeId: string,
  payload: { nom: string; date_debut?: string | null; date_fin?: string | null },
): Promise<TrimestreClasse> {
  return appelApi<TrimestreClasse>(
    `/classes/${encodeURIComponent(classeId)}/trimestres`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function supprimerTrimestreClasse(
  classeId: string,
  trimestreId: string,
): Promise<void> {
  await appelApi(
    `/classes/${encodeURIComponent(classeId)}/trimestres/${encodeURIComponent(trimestreId)}`,
    { method: "DELETE" },
  );
}

export async function fetchEmploiDuTempsClasse(
  classeId: string,
): Promise<EmploiDuTempsCreneau[]> {
  return appelApi<EmploiDuTempsCreneau[]>(
    `/classes/${encodeURIComponent(classeId)}/emploi-du-temps`,
  );
}

export async function creerCreneauEmploiDuTemps(
  classeId: string,
  payload: {
    matiere_id: string;
    jour_semaine: number;
    heure_debut: string;
    heure_fin: string;
    salle?: string | null;
  },
): Promise<EmploiDuTempsCreneau> {
  return appelApi<EmploiDuTempsCreneau>(
    `/classes/${encodeURIComponent(classeId)}/emploi-du-temps`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function supprimerCreneauEmploiDuTemps(
  classeId: string,
  creneauId: string,
): Promise<void> {
  await appelApi(
    `/classes/${encodeURIComponent(classeId)}/emploi-du-temps/${encodeURIComponent(creneauId)}`,
    { method: "DELETE" },
  );
}

export async function fetchEmploiDuTempsScolaireEleve(): Promise<
  EmploiDuTempsEleveCreneau[]
> {
  return appelApi<EmploiDuTempsEleveCreneau[]>(
    "/classes/emploi-du-temps/eleve",
  );
}

export async function fetchNotesOfficiellesClasse(
  classeId: string,
): Promise<NoteOfficielle[]> {
  return appelApi<NoteOfficielle[]>(
    `/classes/${encodeURIComponent(classeId)}/notes`,
  );
}

export async function creerNoteOfficielleClasse(
  classeId: string,
  payload: {
    inscription_id: string;
    matiere_id: string;
    trimestre_id: string | null;
    valeur: number;
    coefficient: number;
    type_evaluation: string;
    commentaire: string | null;
  },
): Promise<NoteOfficielle> {
  return appelApi<NoteOfficielle>(
    `/classes/${encodeURIComponent(classeId)}/notes`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function supprimerNoteOfficielleClasse(
  classeId: string,
  noteId: string,
): Promise<void> {
  await appelApi(
    `/classes/${encodeURIComponent(classeId)}/notes/${encodeURIComponent(noteId)}`,
    { method: "DELETE" },
  );
}

// ------------------------------------------- 0025 : invitations professeur

export type InvitationProfesseurClasse = {
  id: string;
  email_invite: string;
  specialite: string | null;
  expire_le: string;
  created_at: string;
};

export type InvitationProfesseurRecue = {
  id: string;
  etablissement_id: string;
  etablissement_nom: string;
  classe_id: string;
  classe_nom: string;
  specialite: string | null;
  expire_le: string;
};

export async function fetchInvitationsProfesseurClasse(
  classeId: string,
): Promise<InvitationProfesseurClasse[]> {
  return appelApi<InvitationProfesseurClasse[]>(
    `/classes/${encodeURIComponent(classeId)}/invitations-professeur`,
  );
}

export async function annulerInvitationProfesseur(invitationId: string): Promise<void> {
  await appelApi(
    `/classes/invitations-professeur/${encodeURIComponent(invitationId)}/cancel`,
    { method: "POST" },
  );
}

export async function fetchInvitationsProfesseurRecues(): Promise<InvitationProfesseurRecue[]> {
  return appelApi<InvitationProfesseurRecue[]>("/classes/invitations-professeur/recues");
}

export async function accepterInvitationProfesseur(
  invitationId: string,
): Promise<{ professeur_id: string }> {
  return appelApi<{ professeur_id: string }>(
    `/classes/invitations-professeur/${encodeURIComponent(invitationId)}/accepter`,
    { method: "POST" },
  );
}

export async function refuserInvitationProfesseur(invitationId: string): Promise<void> {
  await appelApi(
    `/classes/invitations-professeur/${encodeURIComponent(invitationId)}/refuser`,
    { method: "POST" },
  );
}
