/** Les séances que l'élève a refusées, gardées sur cet appareil jusqu'à la fin de la semaine proposée. */
const CLE = "gradetrack:seances-ecartees";

function lire(): Record<string, string> {
  try {
    const lu: unknown = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    return lu && typeof lu === "object" ? (lu as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function seancesEcartees(aujourdhui: string): Set<string> {
  return new Set(Object.entries(lire()).flatMap(([titre, fin]) => (fin >= aujourdhui ? [titre] : [])));
}

export function ecarterSeances(titres: string[], aujourdhui: string, fin: string): void {
  const gardees = Object.entries(lire()).filter(([, date]) => date >= aujourdhui);
  try {
    localStorage.setItem(CLE, JSON.stringify({ ...Object.fromEntries(gardees), ...Object.fromEntries(titres.map((t) => [t, fin])) }));
  } catch {
    // Stockage refusé : la proposition reviendra simplement.
  }
}
