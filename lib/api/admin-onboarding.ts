import { appelApi } from "@/lib/api/client";
import type { FonctionDirection } from "@/lib/ecole/direction";

export type EtablissementDisponible = {
  id: string;
  nom: string;
  ville: string;
};

export type DemandeAdmin = {
  id: string;
  etablissement_id: string;
  etablissement_nom: string;
  ville: string;
  statut: string;
  created_at: string;
};

export type DemandeAdminAExaminer = {
  id: string;
  etablissement_id: string;
  etablissement_nom: string;
  utilisateur_id: string;
  email: string;
  nom: string;
  prenom: string;
  created_at: string;
};

export async function creerEtablissementAdmin(payload: {
  nom: string;
  ville: string;
  type_etablissement: string;
  calendrier?: "trimestre" | "semestre";
  departement?: string | null;
  commune?: string | null;
  nom_classe: string;
  niveau_classe: string;
  serie_classe?: string | null;
  annee_scolaire: string | null;
}): Promise<{ etablissement_id: string; classe_id: string; referentiel_prerempli?: number }> {
  return appelApi("/admin-onboarding/establishments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function rechercherEtablissementsAdmin(
  query: string,
): Promise<EtablissementDisponible[]> {
  const params = new URLSearchParams({ q: query });
  return appelApi(`/admin-onboarding/establishments?${params}`);
}

export async function demanderAccesAdmin(
  etablissementId: string,
): Promise<{ id: string }> {
  return appelApi(`/admin-onboarding/requests/${encodeURIComponent(etablissementId)}`, {
    method: "POST",
  });
}

export async function fetchMesDemandesAdmin(): Promise<DemandeAdmin[]> {
  return appelApi("/admin-onboarding/requests/mine");
}

export async function fetchDemandesAdminAExaminer(): Promise<
  DemandeAdminAExaminer[]
> {
  return appelApi("/admin-onboarding/requests/pending");
}

export async function deciderDemandeAdmin(
  demandeId: string,
  approuver: boolean,
  fonction: FonctionDirection | null = null,
): Promise<void> {
  await appelApi(
    `/admin-onboarding/requests/${encodeURIComponent(demandeId)}/decision`,
    {
      method: "POST",
      body: JSON.stringify({ approuver, fonction }),
    },
  );
}
