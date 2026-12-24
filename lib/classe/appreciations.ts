import type { ContenuBulletin, LigneBulletin } from "@/lib/api/bulletins";

/**
 * Propositions d'appréciations, construites par des règles à partir des moyennes.
 * Aucune IA : les notes ne quittent pas GradeTrack. Le professeur relit et enregistre.
 *
 * Les phrases n'accordent rien avec l'élève : GradeTrack ne connaît pas son genre.
 * Elles disent ce que montrent les notes, jamais pourquoi.
 */

type Niveau = "excellent" | "tres_bien" | "bien" | "assez_bien" | "passable" | "insuffisant" | "faible";
type Fait = "baisse" | "progres" | "compo_basse" | "compo_haute" | "irregulier";

/** Écart de moyenne, en points, à partir duquel on parle de progrès ou de baisse. */
const ECART_PERIODE = 1.5;
const ECART_COMPOSITION = 3;
const ECART_DEVOIRS = 6;

const arrondi = (valeur: number) => Math.round(valeur * 100) / 100;

/** Mêmes seuils que `appreciation_auto` (migration 0045). */
const MENTIONS: [number, string, Niveau][] = [
  [18, "Excellent", "excellent"],
  [16, "Très bien", "tres_bien"],
  [14, "Bien", "bien"],
  [12, "Assez bien", "assez_bien"],
  [10, "Passable", "passable"],
  [8, "Insuffisant", "insuffisant"],
  [7, "Médiocre", "faible"],
  [-Infinity, "Très faible", "faible"],
];
const mention = (moyenne: number) => MENTIONS.find(([seuil]) => arrondi(moyenne) >= seuil)!;

/** Ce que le bulletin imprime quand le professeur n'a rien écrit. */
export function appreciationAuto(moyenne: number | null): string | null {
  return moyenne === null ? null : mention(moyenne)[1];
}

const CONSTATS: Record<Niveau, string[]> = {
  excellent: ["Excellent travail.", "Résultats remarquables.", "Un niveau excellent."],
  tres_bien: ["Très bon travail.", "De très bons résultats.", "Un ensemble très solide."],
  bien: ["Bon travail.", "De bons résultats.", "Un ensemble solide."],
  assez_bien: ["Travail satisfaisant.", "Des résultats assez bons.", "Un ensemble correct."],
  passable: ["Résultats moyens.", "La moyenne est atteinte.", "Un ensemble encore juste."],
  insuffisant: ["Résultats insuffisants.", "La moyenne n’est pas atteinte.", "Un ensemble fragile."],
  faible: ["Résultats très insuffisants.", "De grandes difficultés.", "Les bases ne sont pas acquises."],
};

const CONSEILS: Record<Niveau, string[]> = {
  excellent: ["Il faut continuer ainsi.", "À poursuivre."],
  tres_bien: ["Il faut continuer ainsi.", "À poursuivre."],
  bien: ["Il faut garder ce rythme.", "Encore un effort pour viser l’excellence."],
  assez_bien: ["Encore un effort pour aller plus haut.", "Il est possible de faire mieux."],
  passable: ["Un travail plus régulier est nécessaire.", "Il faut consolider les bases."],
  insuffisant: ["Il faut travailler plus régulièrement.", "Il faut reprendre les bases sans attendre."],
  faible: ["Un soutien est nécessaire.", "Il faut reprendre les bases, avec de l’aide."],
};

function phrasesFait(fait: Fait, periode: string): [constat: string, conseil: string | null] {
  switch (fait) {
    case "baisse":
      return [`En baisse depuis le ${periode} précédent.`, "Il faut réagir dès maintenant."];
    case "progres":
      return [`En progrès depuis le ${periode} précédent.`, null];
    case "compo_basse":
      return ["La composition est moins réussie que les devoirs.", "La composition est à mieux préparer."];
    case "compo_haute":
      return ["La composition est mieux réussie que les devoirs.", null];
    case "irregulier":
      return ["Les notes sont irrégulières.", "Il faut plus de régularité."];
  }
}

const CONDUITE: [number, string[]][] = [
  [16, ["Conduite exemplaire.", "Très bonne conduite."]],
  [14, ["Bonne conduite.", "Bon comportement en classe."]],
  [12, ["Conduite correcte.", "Comportement correct."]],
  [10, ["Conduite à améliorer.", "Des efforts de comportement sont attendus."]],
  [-Infinity, ["Conduite insuffisante. Un changement est nécessaire.", "Le comportement doit changer."]],
];

const estConduite = (nom: string) => /^conduite\b/i.test(nom.trim());

/** Écart avec la période précédente, arrondi au centième, ou null si on ne peut pas comparer. */
export function evolution(moyenne: number | null, precedente: number | null | undefined): number | null {
  return moyenne === null || precedente === null || precedente === undefined ? null : arrondi(moyenne - precedente);
}

function faitEvolution(ecart: number | null): Fait | null {
  if (ecart === null) return null;
  return ecart <= -ECART_PERIODE ? "baisse" : ecart >= ECART_PERIODE ? "progres" : null;
}

function faitMarquant(ligne: LigneBulletin, precedente: number | null | undefined): Fait | null {
  const change = faitEvolution(evolution(ligne.moyenne, precedente));
  if (change) return change;
  const classe = [ligne.interrogations, ...ligne.devoirs].filter((n): n is number => n !== null);
  // Un zéro est le plus souvent une absence : on n'en tire aucune comparaison.
  if (ligne.composition && classe.length && !classe.includes(0)) {
    const ecart = ligne.composition - classe.reduce((a, b) => a + b, 0) / classe.length;
    if (ecart <= -ECART_COMPOSITION) return "compo_basse";
    if (ecart >= ECART_COMPOSITION) return "compo_haute";
  }
  if (ligne.devoirs.length > 1 && !ligne.devoirs.includes(0)) {
    if (Math.max(...ligne.devoirs) - Math.min(...ligne.devoirs) >= ECART_DEVOIRS) return "irregulier";
  }
  return null;
}

/** Même élève, même départ : deux voisins de liste n'ont pas tous la même phrase. */
function depart(cle: string): number {
  let somme = 0;
  for (const lettre of cle) somme = (somme * 31 + lettre.charCodeAt(0)) >>> 0;
  return somme;
}

const uniques = (phrases: string[]) => [...new Set(phrases)];

/** Du plus précis au plus court ; vide si la matière n'a pas de moyenne. */
export function proposerMatiere(
  ligne: LigneBulletin,
  { cle, precedente, calendrier }: { cle: string; precedente?: number | null; calendrier: "trimestre" | "semestre" },
): string[] {
  if (ligne.moyenne === null) return [];
  const moyenne = arrondi(ligne.moyenne);
  const n = depart(cle + ligne.matiere_id);
  const tourner = (liste: string[], pas: number) => liste[(n + pas) % liste.length];

  if (estConduite(ligne.nom)) {
    const phrases = CONDUITE.find(([seuil]) => moyenne >= seuil)![1];
    return uniques([tourner(phrases, 0), tourner(phrases, 1)]);
  }

  const niveau = mention(moyenne)[2];
  const constats = CONSTATS[niveau];
  const conseils = CONSEILS[niveau];
  const fait = faitMarquant(ligne, precedente);
  const [constat, conseil] = fait ? phrasesFait(fait, calendrier) : [null, null];
  return uniques([
    constat ? `${tourner(constats, 0)} ${constat}` : `${tourner(constats, 0)} ${tourner(conseils, 0)}`,
    `${tourner(constats, 1)} ${conseil ?? tourner(conseils, 1)}`,
    ...(constat ? [`${constat} ${conseil ?? tourner(conseils, 0)}`] : []),
    `${tourner(constats, 2)} ${tourner(conseils, 0)}`,
    tourner(constats, 0),
  ]);
}

const enumerer = (noms: string[]) => noms.join(" et ");

/** Appréciation générale du conseil : niveau, évolution, points forts, matières à renforcer. */
export function proposerConseil(contenu: ContenuBulletin, cle: string): string[] {
  if (contenu.moyenne === null) return [];
  const niveau = mention(contenu.moyenne)[2];
  const n = depart(cle);
  const tourner = (liste: string[], pas: number) => liste[(n + pas) % liste.length];

  const precedente = contenu.bilans.find((b) => b.rang_periode === contenu.periode.rang - 1)?.moyenne;
  const change = faitEvolution(evolution(contenu.moyenne, precedente));
  const [constat, conseil] = change ? phrasesFait(change, contenu.periode.calendrier) : [null, null];

  const notees = contenu.matieres
    .filter((m): m is LigneBulletin & { moyenne: number } => m.moyenne !== null && !estConduite(m.nom))
    .sort((a, b) => b.moyenne - a.moyenne);
  const fortes = notees.filter((m) => arrondi(m.moyenne) >= 12).slice(0, 2);
  const faibles = notees.filter((m) => arrondi(m.moyenne) < 10).slice(-2).reverse();
  const matieres = [
    fortes.length ? `${fortes.length > 1 ? "Points forts" : "Point fort"} : ${enumerer(fortes.map((m) => m.nom))}.` : "",
    faibles.length ? `À renforcer : ${enumerer(faibles.map((m) => m.nom))}.` : "",
  ];

  const phrase = (...morceaux: (string | null)[]) => morceaux.filter(Boolean).join(" ");
  return uniques([
    phrase(tourner(CONSTATS[niveau], 0), constat, ...matieres),
    phrase(tourner(CONSTATS[niveau], 1), ...matieres, conseil ?? tourner(CONSEILS[niveau], 0)),
    phrase(tourner(CONSTATS[niveau], 2), constat, conseil ?? tourner(CONSEILS[niveau], 1)),
  ]).filter((p) => p.length <= 400);
}
