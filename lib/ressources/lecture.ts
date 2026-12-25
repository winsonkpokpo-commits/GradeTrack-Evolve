/** Encyclopédies libres : leur texte est affiché par GradeTrack. */
const ARTICLES = new Set(["fr.vikidia.org", "fr.wikipedia.org", "fr.wikiversity.org", "fr.wikibooks.org"]);

/** Sites vérifiés dans Chrome, affichés dans un cadre. Les autres l’interdisent ou y marchent mal (Khan Academy). */
const CADRES = new Set([
  "code.org",
  "ptable.com",
  "pythontutor.com",
  "www.bbc.co.uk",
  "www.desmos.com",
  "www.france-ioi.org",
  "www.fun-mooc.fr",
  "www.geogebra.org",
  "www.maths-et-tiques.fr",
  "www.philolog.fr",
]);

export type ModeLecture = "article" | "cadre";

/** Comment lire cette page sans quitter GradeTrack ; `null` : seulement dans un nouvel onglet. */
export function modeLecture(adresse: string): ModeLecture | null {
  let url: URL;
  try {
    url = new URL(adresse);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (ARTICLES.has(url.hostname)) return url.pathname.startsWith("/wiki/") ? "article" : null;
  // Les simulations s'affichent, pas le reste du site PhET.
  if (url.hostname === "phet.colorado.edu") return url.pathname.startsWith("/sims/") ? "cadre" : null;
  return CADRES.has(url.hostname) ? "cadre" : null;
}

/** Recherche directe chez les sites qui la permettent par une adresse. */
export const SITES_PARTENAIRES = [
  { nom: "Khan Academy", adresse: (q: string) => `https://fr.khanacademy.org/search?page_search_query=${encodeURIComponent(q)}` },
  { nom: "Maths et tiques", adresse: (q: string) => `https://www.maths-et-tiques.fr/index.php/component/search/?searchword=${encodeURIComponent(q)}` },
] as const;
