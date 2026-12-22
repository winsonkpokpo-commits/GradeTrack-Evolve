import type { Periode } from "@/lib/api/annee-scolaire";
import { NIVEAUX, type Calendrier } from "@/lib/ecole/benin";

type ClasseSimple = { id: string; nom: string; niveau: string; serie?: string | null };

/** Année scolaire d'une date : elle commence en août. */
export function anneeDe(date: Date): string {
  const debut = date.getMonth() >= 7 ? date.getFullYear() : date.getFullYear() - 1;
  return `${debut}-${debut + 1}`;
}

export function anneeSuivante(libelle: string): string {
  const fin = Number(libelle.slice(5));
  return `${fin}-${fin + 1}`;
}

/** Dates de départ indicatives, que l'établissement ajuste à son calendrier. */
export function periodesParDefaut(libelle: string, calendrier: Calendrier): Periode[] {
  const a = libelle.slice(0, 4);
  const b = libelle.slice(5);
  return calendrier === "semestre"
    ? [
        { nom: "1er semestre", date_debut: `${a}-09-15`, date_fin: `${b}-01-31` },
        { nom: "2e semestre", date_debut: `${b}-02-01`, date_fin: `${b}-06-30` },
      ]
    : [
        { nom: "1er trimestre", date_debut: `${a}-09-15`, date_fin: `${a}-12-20` },
        { nom: "2e trimestre", date_debut: `${b}-01-04`, date_fin: `${b}-03-31` },
        { nom: "3e trimestre", date_debut: `${b}-04-01`, date_fin: `${b}-06-30` },
      ];
}

/** « 6e A » (niveau 6e) → « a » : ce qui distingue les classes d'un même niveau. */
function groupe(classe: ClasseSimple): string {
  const nom = classe.nom.trim().toLowerCase();
  const niveau = classe.niveau.trim().toLowerCase();
  return (nom.startsWith(niveau) ? nom.slice(niveau.length) : nom).replace(/[^a-z0-9]/g, "");
}

/**
 * Classe proposée à la fin de l'année. Un identifiant de classe, « aucune »
 * (fin de Terminale) ou « » quand l'établissement doit choisir, par exemple
 * après la 3e où la série dépend de l'orientation.
 */
export function destinationProposee(classe: ClasseSimple, classes: ClasseSimple[]): string {
  const rang = (NIVEAUX as readonly string[]).indexOf(classe.niveau);
  if (rang === -1) return "";
  if (rang === NIVEAUX.length - 1) return "aucune";
  const candidates = classes.filter(
    (c) => c.niveau === NIVEAUX[rang + 1] && (c.serie || "") === (classe.serie || ""),
  );
  const jumelle = candidates.find((c) => groupe(c) === groupe(classe));
  return (jumelle ?? (candidates.length === 1 ? candidates[0] : undefined))?.id ?? "";
}
