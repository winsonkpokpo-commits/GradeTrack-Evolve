import type { EleveImport } from "@/lib/api/liste-classe";

export type LigneLue = EleveImport & { numero: number; probleme: string | null };

const sansAccent = (texte: string) =>
  texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** « 02/03/2014 », « 2-3-2014 » ou « 2014-03-02 » → « 2014-03-02 » ; null si ce n'est pas une date. */
export function lireDate(texte: string): string | null {
  const t = texte.trim();
  const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  const [a, m, j] = fr ? [fr[3], fr[2], fr[1]] : iso ? [iso[1], iso[2], iso[3]] : [];
  if (!a) return null;
  const date = new Date(Date.UTC(Number(a), Number(m) - 1, Number(j)));
  // Refuse le 31 février, que Date décalerait en mars.
  if (date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(j)) return null;
  return date.toISOString().slice(0, 10);
}

/** « DOSSOU YOVO Awa Marie » : les mots en majuscules forment le nom. */
function separerNom(texte: string): { nom: string; prenom: string } {
  const mots = texte.trim().split(/\s+/);
  const majuscule = (mot: string) => mot.length > 1 && mot === mot.toUpperCase() && /\p{L}/u.test(mot);
  const enMajuscules = mots.filter(majuscule);
  if (enMajuscules.length > 0 && enMajuscules.length < mots.length) {
    return { nom: enMajuscules.join(" "), prenom: mots.filter((m) => !majuscule(m)).join(" ") };
  }
  return { nom: mots[0] ?? "", prenom: mots.slice(1).join(" ") };
}

type Colonnes = { nom: number; prenom: number; date: number; matricule: number };

function lireEntete(cellules: string[]): Colonnes | null {
  const noms = cellules.map(sansAccent);
  const prenom = noms.findIndex((c) => c.startsWith("prenom"));
  const nom = noms.findIndex((c) => c.startsWith("nom"));
  if (nom === -1) return null;
  const matricule = noms.findIndex((c) => c.startsWith("matricule") || c.includes("educmaster"));
  return { nom, prenom, matricule, date: noms.findIndex((c) => c.includes("naissance") || c === "date" || c.startsWith("ne")) };
}

/**
 * Lit une liste collée depuis Excel, Word ou un fichier CSV : colonnes séparées
 * par tabulation, point-virgule ou virgule, ou « NOM Prénom » sur une ligne.
 * Le matricule est lu quand sa colonne porte un titre ; les numéros sont ignorés.
 */
export function lireListe(texte: string, aujourdhui = new Date()): LigneLue[] {
  const lignes = texte
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((contenu, i) => ({ contenu, numero: i + 1 }))
    .filter((l) => /\p{L}/u.test(l.contenu));
  const separateur = ["\t", ";", ","].find((s) => lignes.some((l) => l.contenu.includes(s)));
  const jour = aujourdhui.toISOString().slice(0, 10);
  let colonnes: Colonnes | null = null;

  return lignes.flatMap(({ contenu, numero }, index) => {
    const cellules = (separateur ? contenu.split(separateur) : [contenu]).map((c) =>
      c.trim().replace(/^"(.*)"$/, "$1").trim(),
    );
    if (index === 0) {
      colonnes = lireEntete(cellules);
      if (colonnes) return [];
    }
    let nom = "";
    let prenom = "";
    let brute = "";
    let matricule = "";
    if (colonnes) {
      nom = cellules[colonnes.nom] ?? "";
      prenom = cellules[colonnes.prenom] ?? "";
      brute = cellules[colonnes.date] ?? "";
      matricule = cellules[colonnes.matricule] ?? "";
      // Une seule colonne « Nom et prénoms ».
      if (colonnes.prenom === -1) ({ nom, prenom } = separerNom(nom));
    } else {
      brute = cellules.find((c) => lireDate(c) !== null) ?? "";
      const textes = cellules.filter((c) => /\p{L}/u.test(c) && !/\d/.test(c));
      if (textes.length >= 2) [nom, prenom] = textes;
      else ({ nom, prenom } = separerNom((textes[0] ?? contenu).replace(/^\s*\d+[.)\s-]*/, "")));
    }
    const date = brute ? lireDate(brute) : null;
    let probleme: string | null = null;
    if (!nom || !prenom) probleme = "Nom ou prénom manquant";
    else if (nom.length > 80 || prenom.length > 80) probleme = "Nom trop long";
    else if (matricule.length > 30) probleme = "Matricule trop long";
    else if (brute && !date) probleme = "Date de naissance illisible";
    else if (date && (date < "1950-01-01" || date > jour)) probleme = "Date de naissance impossible";
    return [{ numero, nom, prenom, date_naissance: date, matricule: matricule || null, probleme }];
  });
}

/** Texte d'un fichier CSV : UTF-8, sinon l'encodage d'Excel sous Windows. */
export function decoderFichier(octets: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder("windows-1252").decode(octets);
  }
}
