/** Repères de l'enseignement secondaire général au Bénin. */

export const NIVEAUX = ["6e", "5e", "4e", "3e", "2nde", "1re", "Tle"] as const;
export const SERIES = ["A1", "A2", "B", "C", "D"] as const;

export const DEPARTEMENTS = [
  "Alibori",
  "Atacora",
  "Atlantique",
  "Borgou",
  "Collines",
  "Couffo",
  "Donga",
  "Littoral",
  "Mono",
  "Ouémé",
  "Plateau",
  "Zou",
] as const;

export type Calendrier = "trimestre" | "semestre";

export const TYPES_ETABLISSEMENT: { valeur: string; libelle: string; calendrier: Calendrier }[] = [
  { valeur: "ceg", libelle: "CEG (public)", calendrier: "semestre" },
  { valeur: "lycee", libelle: "Lycée public", calendrier: "semestre" },
  { valeur: "lycee_technique", libelle: "Lycée technique (public)", calendrier: "semestre" },
  { valeur: "college_prive", libelle: "Collège privé", calendrier: "trimestre" },
  { valeur: "complexe_scolaire", libelle: "Complexe scolaire (privé)", calendrier: "trimestre" },
];

/** Libellé d'un type, y compris les anciens types saisis avant les listes. */
export function libelleType(valeur: string | null | undefined): string {
  const connu = TYPES_ETABLISSEMENT.find((type) => type.valeur === valeur);
  if (connu) return connu.libelle;
  const anciens: Record<string, string> = {
    college: "Collège",
    primaire: "École primaire",
    universite: "Université",
  };
  return (valeur && anciens[valeur]) || valeur || "";
}

/** Calendrier habituel d'un type : semestres dans le public, trimestres dans le privé. */
export function calendrierParDefaut(type: string): Calendrier {
  return TYPES_ETABLISSEMENT.find((t) => t.valeur === type)?.calendrier ?? "trimestre";
}

/** La série ne concerne que le second cycle. */
export function aUneSerie(niveau: string): boolean {
  return niveau === "2nde" || niveau === "1re" || niveau === "Tle";
}

export function libelleCalendrier(calendrier: Calendrier): string {
  return calendrier === "semestre" ? "Semestres" : "Trimestres";
}
