import { appelApi } from "@/lib/api/client";

export type FicheEleve = {
  inscription_id: string;
  nom: string | null;
  prenom: string | null;
  actif: boolean;
  matricule: string | null;
  /** Image en texte (data:image/…). */
  photo: string | null;
};
export type FichesClasse = { peut_gerer: boolean; logo: string | null; eleves: FicheEleve[] };
export type ImagesFamille = {
  /** Bulletin → établissement. */
  bulletins: Record<string, string>;
  logos: Record<string, string>;
  photos: Record<string, string>;
};

const fiches = (classeId: string) => `/classes/${encodeURIComponent(classeId)}/fiches`;
const logo = (etablissementId: string) => `/etablissements/${encodeURIComponent(etablissementId)}/logo`;
const put = (url: string, corps: unknown) => appelApi<void>(url, { method: "PUT", body: JSON.stringify(corps) });

export const fetchFichesClasse = (classeId: string): Promise<FichesClasse> => appelApi(fiches(classeId));

/** `null` retire la photo. */
export const enregistrerPhoto = (classeId: string, inscriptionId: string, image: string | null): Promise<void> =>
  put(`${fiches(classeId)}/${encodeURIComponent(inscriptionId)}/photo`, { image });

export const enregistrerMatricule = (classeId: string, inscriptionId: string, matricule: string): Promise<void> =>
  put(`${fiches(classeId)}/${encodeURIComponent(inscriptionId)}/matricule`, { matricule: matricule.trim() || null });

export const fetchLogo = (etablissementId: string): Promise<{ image: string | null }> => appelApi(logo(etablissementId));

export const enregistrerLogo = (etablissementId: string, image: string | null): Promise<void> =>
  put(logo(etablissementId), { image });

export const fetchImagesFamille = (eleveId?: string): Promise<ImagesFamille> =>
  appelApi(`/mes-bulletins/images${eleveId ? `?eleve_id=${encodeURIComponent(eleveId)}` : ""}`);
