/**
 * Sites dont une image d'aperçu est livrée avec l'application (public/ressources/<site>.webp).
 * Rien n'est demandé au site lui-même : il ne voit pas ce que l'élève consulte.
 */
const SITES = new Set([
  "alloprof.qc.ca",
  "bbc.co.uk",
  "cnrtl.fr",
  "code.org",
  "desmos.com",
  "dictionary.cambridge.org",
  "duolingo.com",
  "fr.khanacademy.org",
  "france-ioi.org",
  "fun-mooc.fr",
  "geogebra.org",
  "leconjugueur.lefigaro.fr",
  "lumni.fr",
  "manuel.sesamath.net",
  "mathenpoche.sesamath.net",
  "maths-et-tiques.fr",
  "officedubacbenin.bj",
  "phet.colorado.edu",
  "philolog.fr",
  "ptable.com",
  "pythontutor.com",
  "radiofrance.fr",
  "scratch.mit.edu",
  "unesco.org",
]);

/** « https://www.lumni.fr/… » → « lumni.fr ». */
export function siteDe(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function miniatureDe(url: string): string | null {
  const site = siteDe(url);
  return SITES.has(site) ? `/ressources/${site}.webp` : null;
}
