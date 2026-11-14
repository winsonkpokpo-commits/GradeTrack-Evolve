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
  await appelApi(`/classes/invitations/${encodeURIComponent(invitationId)}/accept`, {
    method: "POST",
  });
}

export async function annulerInvitationScolaire(
  invitationId: string,
): Promise<void> {
  await appelApi(`/classes/invitations/${encodeURIComponent(invitationId)}/cancel`, {
    method: "POST",
  });
}
