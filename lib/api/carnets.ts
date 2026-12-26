import { appelApi } from "@/lib/api/client";

export type TypeSource = "texte" | "lien" | "pdf";

export type Carnet = {
  id: string;
  titre: string;
  matiere_id: string | null;
  description: string | null;
  nb_sources: number;
  created_at: string | null;
  updated_at: string | null;
};

export type NiveauTravail = "bases" | "consolider" | "approfondir";

/** `conseil` et `raison` viennent des règles ; `choisi` : l'élève a décidé lui-même. */
export type NiveauCarnet = { niveau: NiveauTravail; choisi: boolean; conseil: NiveauTravail; raison: string };

export type SourceCarnet = {
  id: string;
  carnet_id: string;
  type: TypeSource;
  titre: string;
  url: string | null;
  nb_caracteres: number;
  created_at: string | null;
};

export type CarnetDetail = Carnet & { sources: SourceCarnet[] };

export type Passage = { id: string; ordre: number; texte: string };

export type SourceDetail = SourceCarnet & { passages: Passage[] };

/** Les termes trouvés sont encadrés par ⟦ et ⟧ dans `extrait`. */
export type ResultatRecherche = {
  source_id: string;
  source_titre: string;
  source_type: TypeSource;
  passage_id: string;
  ordre: number;
  extrait: string;
  rang: number;
};

const base = (carnetId: string) => `/carnets/${encodeURIComponent(carnetId)}`;

export function fetchCarnets(): Promise<Carnet[]> {
  return appelApi("/carnets");
}

export function creerCarnet(donnees: {
  titre: string;
  matiere_id?: string | null;
  description?: string | null;
}): Promise<Carnet> {
  return appelApi("/carnets", { method: "POST", body: JSON.stringify(donnees) });
}

export function fetchCarnet(carnetId: string): Promise<CarnetDetail> {
  return appelApi(base(carnetId));
}

export function modifierCarnet(
  carnetId: string,
  donnees: { titre?: string; matiere_id?: string | null; description?: string | null },
): Promise<Carnet> {
  return appelApi(base(carnetId), { method: "PATCH", body: JSON.stringify(donnees) });
}

export function fetchNiveau(carnetId: string): Promise<NiveauCarnet> {
  return appelApi(`${base(carnetId)}/niveau`);
}

/** `null` : laisser les règles décider. */
export function choisirNiveau(carnetId: string, niveau: NiveauTravail | null): Promise<NiveauCarnet> {
  return appelApi(`${base(carnetId)}/niveau`, { method: "PUT", body: JSON.stringify({ niveau }) });
}

export function supprimerCarnet(carnetId: string): Promise<void> {
  return appelApi(base(carnetId), { method: "DELETE" });
}

export function ajouterTexte(
  carnetId: string,
  donnees: { titre: string; contenu: string },
): Promise<SourceCarnet> {
  return appelApi(`${base(carnetId)}/sources/texte`, {
    method: "POST",
    body: JSON.stringify(donnees),
  });
}

export function ajouterLien(
  carnetId: string,
  donnees: { titre: string; url: string; note?: string },
): Promise<SourceCarnet> {
  return appelApi(`${base(carnetId)}/sources/lien`, {
    method: "POST",
    body: JSON.stringify(donnees),
  });
}

/** Donne à Eureka le texte d'un article déjà ajouté comme lien. */
export function lirePageDuLien(carnetId: string, sourceId: string): Promise<SourceCarnet> {
  return appelApi(`${base(carnetId)}/sources/${encodeURIComponent(sourceId)}/texte`, { method: "POST" });
}

export function ajouterPdf(
  carnetId: string,
  fichier: File,
  titre?: string,
): Promise<SourceCarnet> {
  const formulaire = new FormData();
  formulaire.set("fichier", fichier);
  if (titre?.trim()) formulaire.set("titre", titre.trim());
  return appelApi(`${base(carnetId)}/sources/pdf`, { method: "POST", body: formulaire });
}

export type PhotoLue = { titre: string; texte: string; utilisations_restantes: number };

/** Recopie une page photographiée. Rien n'est enregistré : le texte revient pour être relu. */
export function lirePhoto(carnetId: string, photo: Blob): Promise<PhotoLue> {
  const formulaire = new FormData();
  formulaire.set("photo", photo, "page.jpg");
  return appelApi(`${base(carnetId)}/photos/lire`, { method: "POST", body: formulaire });
}

export function fetchSource(carnetId: string, sourceId: string): Promise<SourceDetail> {
  return appelApi(`${base(carnetId)}/sources/${encodeURIComponent(sourceId)}`);
}

export function supprimerSource(carnetId: string, sourceId: string): Promise<void> {
  return appelApi(`${base(carnetId)}/sources/${encodeURIComponent(sourceId)}`, {
    method: "DELETE",
  });
}

export function rechercherCarnet(
  carnetId: string,
  requete: string,
): Promise<ResultatRecherche[]> {
  return appelApi(`${base(carnetId)}/recherche?q=${encodeURIComponent(requete)}`);
}

/** Découpe un extrait en segments, pour surligner sans jamais injecter de HTML. */
export function segmentsExtrait(extrait: string): { texte: string; trouve: boolean }[] {
  const segments: { texte: string; trouve: boolean }[] = [];
  const motif = /⟦([^⟧]*)⟧/g;
  let position = 0;
  for (const correspondance of extrait.matchAll(motif)) {
    const debut = correspondance.index ?? 0;
    if (debut > position) segments.push({ texte: extrait.slice(position, debut), trouve: false });
    segments.push({ texte: correspondance[1], trouve: true });
    position = debut + correspondance[0].length;
  }
  if (position < extrait.length) segments.push({ texte: extrait.slice(position), trouve: false });
  return segments;
}
