/**
 * Le texte français est la clé : une phrase sans traduction s'affiche en français, jamais vide.
 * `{0}`, `{1}`… sont remplacés par les valeurs.
 */
export type Langue = "fr" | "en";
export type Valeur = string | number | null | undefined | false;
export type Dictionnaire = Readonly<Record<string, string>>;
export type Traducteur = ((cle: string, ...valeurs: Valeur[]) => string) & {
  readonly langue: Langue;
  /** Pour les dates : 24/12/2026 dans les deux langues. */
  readonly locale: "fr-FR" | "en-GB";
};

export const COOKIE_LANGUE = "langue";
export const lireLangue = (valeur: string | undefined): Langue => (valeur === "en" ? "en" : "fr");

const remplir = (modele: string, valeurs: Valeur[]) =>
  valeurs.length ? modele.replace(/\{(\d+)\}/g, (_, n: string) => String(valeurs[Number(n)] || (valeurs[Number(n)] === 0 ? 0 : ""))) : modele;

/**
 * `motifs` : phrases composées par l'API (« À rendre le {0} »), reconnues dans leur texte final.
 */
export function creerTraducteur(langue: Langue, dictionnaire: Dictionnaire = {}, motifs: Dictionnaire = {}): Traducteur {
  const regles = Object.entries(motifs).map(([cle, traduction]) => ({
    forme: new RegExp(`^${cle.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d+\}/g, "(.+?)")}$`),
    traduction,
  }));
  const connues = new Map<string, string>();

  const phrase = (texte: string): string | null => {
    if (Object.hasOwn(dictionnaire, texte)) return dictionnaire[texte];
    for (const { forme, traduction } of regles) {
      const trouve = forme.exec(texte);
      if (trouve) return remplir(traduction, trouve.slice(1).map((v) => phrase(v) ?? v.replace(/^(\d+),(\d+)$/, "$1.$2")));
    }
    return null;
  };
  const texteLibre = (texte: string): string => {
    const connue = connues.get(texte);
    if (connue !== undefined) return connue;
    const traduit =
      phrase(texte) ??
      texte
        .split(/((?<=[.!?])\s+)/)
        .map((p) => phrase(p) ?? p)
        .join("");
    connues.set(texte, traduit);
    return traduit;
  };

  const t = (cle: string, ...valeurs: Valeur[]): string => {
    if (langue === "fr") return remplir(cle, valeurs);
    if (valeurs.length) return remplir(dictionnaire[cle] ?? motifs[cle] ?? cle, valeurs);
    return Object.hasOwn(dictionnaire, cle) ? dictionnaire[cle] : regles.length && cle.length < 1000 ? texteLibre(cle) : cle;
  };
  return Object.assign(t, { langue, locale: langue === "en" ? "en-GB" : "fr-FR" } as const);
}

/** Le français, sans dictionnaire : valeur par défaut des fonctions partagées. */
export const enFrancais = creerTraducteur("fr");
