/**
 * Lien porté par le QR code d'une classe : /ecole?classe=ABCD2345.
 * Jamais « ?code= » : Supabase le prendrait pour un code de connexion.
 */

/** Garde la classe scannée pendant la connexion ou l'inscription. */
export const COOKIE_CLASSE = "gt_classe";
export const DUREE_COOKIE_CLASSE = 60 * 60;

/** Code normalisé, ou null si le texte n'a pas la forme d'un code de classe. */
export function lireCodeClasse(valeur: unknown): string | null {
  if (typeof valeur !== "string") return null;
  const code = valeur.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? code : null;
}

export function lienClasse(origine: string, code: string): string {
  return `${origine}/ecole?classe=${code}`;
}
