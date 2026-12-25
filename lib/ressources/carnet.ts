import type { Carnet } from "@/lib/api/carnets";
import type { MatiereOption } from "@/lib/api/notes";
import type { Ressource } from "@/lib/api/ressources";
import { LIBELLES_MATIERES } from "@/lib/ressources/referentiel";

/** Ce qu'il faut savoir d'une page pour la ranger dans un carnet. */
export type RessourceARanger = Pick<Ressource, "titre" | "url" | "description" | "matieres">;

/** Matière du carnet dans le référentiel : son code, sinon son nom (matière ajoutée par l'élève). */
export function codeDeMatiere(matiereId: string | null, matieres: MatiereOption[]): string | null {
  const matiere = matieres.find((m) => m.id === matiereId);
  if (!matiere) return null;
  if (matiere.code) return matiere.code;
  const nom = matiere.nom.toLocaleLowerCase("fr");
  return Object.keys(LIBELLES_MATIERES).find((code) => LIBELLES_MATIERES[code].toLocaleLowerCase("fr") === nom) ?? null;
}

/** Ce qui correspond d'abord, sans changer l'ordre du reste. */
export function dAbord<T>(liste: T[], correspond: (element: T) => boolean): T[] {
  return [...liste.filter(correspond), ...liste.filter((element) => !correspond(element))];
}

export function carnetsPour(ressource: RessourceARanger, carnets: Carnet[], matieres: MatiereOption[]): Carnet[] {
  return dAbord(carnets, (carnet) => {
    const code = codeDeMatiere(carnet.matiere_id, matieres);
    return code !== null && ressource.matieres.includes(code);
  });
}

/** La page du site n'est pas lue : sa description sert de note, pour la recherche du carnet. */
export function lienDeRessource(ressource: RessourceARanger): { titre: string; url: string; note?: string } {
  const note = ressource.description?.trim();
  return { titre: ressource.titre.slice(0, 200), url: ressource.url, ...(note ? { note } : {}) };
}

export const memeAdresse = (a: string | null, b: string) => a !== null && a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
