// Niveaux du secondaire beninois et libelles des codes du referentiel matieres.
export const NIVEAUX_SCOLAIRES = [
  { code: "6e", libelle: "6e" },
  { code: "5e", libelle: "5e" },
  { code: "4e", libelle: "4e" },
  { code: "3e", libelle: "3e" },
  { code: "2nde", libelle: "2nde" },
  { code: "1ere", libelle: "1ère" },
  { code: "Tle", libelle: "Terminale" },
] as const;

export const LIBELLES_MATIERES: Record<string, string> = {
  MAT: "Mathématiques",
  FRA: "Français",
  ANG: "Anglais",
  LV2: "Langue vivante 2",
  HGE: "Histoire-Géographie",
  PHC: "Physique-Chimie (PCT)",
  SVT: "SVT",
  INF: "Informatique",
  PHI: "Philosophie",
  SES: "Sciences économiques",
  EPS: "EPS",
  ART: "Arts",
  TEC: "Technologie",
};
