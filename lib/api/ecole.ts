import { appelApi } from "@/lib/api/client";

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

// -------------------------------------------------- Phase 7 : Gestion classe

export type EtablissementAdmin = {
  id: string;
  nom: string;
  ville: string;
  type_etablissement: string | null;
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
  annee_scolaire?: string | null;
}): Promise<void> {
  await appelApi("/classes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchElevesClasse(
  classeId: string,
): Promise<EleveClasse[]> {
  return appelApi<EleveClasse[]>(
    `/classes/${encodeURIComponent(classeId)}/eleves`,
  );
}

export async function affecterProfesseurClasse(
  classeId: string,
  payload: { email: string; specialite?: string | null },
): Promise<{ professeur_id: string }> {
  return appelApi<{ professeur_id: string }>(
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
