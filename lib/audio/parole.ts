import { sansMarques } from "@/lib/texte/riche";

/** Texte et voix pour la lecture à haute voix, avec la voix déjà présente sur l'appareil. */

// Pas de « lookbehind » ici : les iPhone d'avant iOS 16.4 ne chargeraient plus la page.
const SYMBOLES: [RegExp, string][] = [
  [/\[\d{1,3}\]/g, " "],
  [/[*_#`]+/g, " "],
  [/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, "$1 $2 $3"],
  // « AM/AB » se lit « AM sur AB », « km/h » reste une unité.
  [/\bkm\/h\b/g, "kilomètres par heure"],
  [/\bm\/s\b/g, "mètres par seconde"],
  [/([A-Z0-9)²³])\s*\/\s*(?=[A-Z0-9(])/g, "$1 sur "],
  [/≤/g, " inférieur ou égal à "],
  [/≥/g, " supérieur ou égal à "],
  [/≠/g, " différent de "],
  [/≈/g, " environ égal à "],
  [/=/g, " égale "],
  [/</g, " inférieur à "],
  [/>/g, " supérieur à "],
  [/[×⋅]/g, " fois "],
  [/÷/g, " divisé par "],
  [/\+/g, " plus "],
  [/−/g, " moins "],
  // « x - 3 », mais ni « 1914 - 1918 » ni un tiret de phrase.
  [/(\b\d{1,3}|\b[A-Za-z]|\)) [-–] (?=(?:\d{1,3}|[A-Za-z]|\()(?!\w))/g, "$1 moins "],
  [/²/g, " au carré "],
  [/³/g, " au cube "],
  [/√/g, " racine de "],
  [/π/g, " pi "],
  [/°\s*C\b/g, " degrés Celsius"],
  [/→/g, " donne "],
];

/** Remplace les symboles que les voix sautent ou épellent mal. */
export function pourLaVoix(texte: string): string {
  return SYMBOLES.reduce((t, [motif, mot]) => t.replace(motif, mot), sansMarques(texte))
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1")
    .trim();
}

const PHRASE_MAX = 180;

/** Phrases courtes : certains navigateurs coupent une lecture trop longue. */
export function decouperPhrases(texte: string): string[] {
  const phrases: string[] = [];
  for (const phrase of pourLaVoix(texte).replace(/([.!?…;:])\s+/g, "$1\n").split("\n")) {
    let reste = phrase.trim();
    while (reste.length > PHRASE_MAX) {
      const debut = reste.slice(0, PHRASE_MAX);
      const coupe = Math.max(debut.lastIndexOf(", ") + 1, 0) || debut.lastIndexOf(" ");
      const fin = coupe > 0 ? coupe : PHRASE_MAX;
      phrases.push(reste.slice(0, fin).trim());
      reste = reste.slice(fin).trim();
    }
    if (reste) phrases.push(reste);
  }
  return phrases;
}

/**
 * Voix française, de préférence installée sur l'appareil (elle marche sans réseau).
 * `undefined` : la liste n'est pas encore connue. `null` : aucune voix française.
 */
export function voixFrancaise(voix: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null | undefined {
  if (!voix.length) return undefined;
  const francaises = voix.filter((v) => /^fr([-_]|$)/i.test(v.lang));
  const note = (v: SpeechSynthesisVoice) => (v.localService ? 2 : 0) + (/^fr[-_]FR/i.test(v.lang) ? 1 : 0);
  return francaises.sort((a, b) => note(b) - note(a))[0] ?? null;
}
