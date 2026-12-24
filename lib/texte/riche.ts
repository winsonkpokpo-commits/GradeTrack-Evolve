import { formuleEnClair } from "@/lib/texte/formule";

/** Lecture du peu de Markdown et des formules que l'IA (ou un cours recopié) peut contenir. */

export type Formule = { latex: string; bloc: boolean };
export type Noeud =
  | { type: "texte"; texte: string }
  | { type: "gras"; enfants: Noeud[] }
  | { type: "italique"; enfants: Noeud[] }
  | { type: "formule"; formule: Formule };
export type Bloc =
  | { type: "paragraphe" | "titre"; contenu: Noeud[] }
  | { type: "liste"; ordonnee: boolean; debut: number; elements: Noeud[][] };

// $$…$$, \[…\], \(…\) et $…$. Comme Pandoc, « 5 $ et 6 $ » n'est pas une formule.
const FORMULES = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)((?:\\[^\n]|[^$\\\n])*(?:\\[^\n]|[^$\\\s]))\$(?!\d)/g;

/** Met les formules à l'abri : leurs * et leurs crochets ne sont pas du Markdown. */
function extraire(texte: string): { texte: string; formules: Formule[] } {
  const formules: Formule[] = [];
  const reste = texte.replace(/[\uE000\uE001]/g, "").replace(FORMULES, (_, a, b, c, d) => {
    formules.push({ latex: String(a ?? b ?? c ?? d).trim(), bloc: a !== undefined || b !== undefined });
    return `\uE000${formules.length - 1}\uE001`;
  });
  return { texte: reste, formules };
}

/** Une formule laissée sans $ reste lisible. */
function enClair(texte: string): string {
  const propre = /\\[A-Za-z]{2,}/.test(texte)
    ? texte.replace(/[^\n]+/g, (ligne) => {
        const [, avant, coeur, apres] = /^(\s*)([\s\S]*?)(\s*)$/.exec(ligne)!;
        return avant + formuleEnClair(coeur) + apres;
      })
    : texte;
  return propre.replace(/([\p{L}\d)])\^(?:\{([-−]?\d+)\}|([-−]?\d+))/gu, (_, base: string, a?: string, b?: string) =>
    base + formuleEnClair(`^{${a ?? b}}`),
  );
}

const MARQUES = /\uE000(\d+)\uE001|\*\*([^\n]+?)\*\*|`([^`\n]+)`|(^|[\s(«])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?=[\s.,;:!?)»]|$)/g;

function lireLigne(texte: string, formules: Formule[]): Noeud[] {
  const noeuds: Noeud[] = [];
  const ajouter = (t: string) => {
    if (t) noeuds.push({ type: "texte", texte: enClair(t) });
  };
  let debut = 0;
  for (const m of texte.matchAll(MARQUES)) {
    ajouter(texte.slice(debut, m.index) + (m[4] ?? ""));
    if (m[1] !== undefined) noeuds.push({ type: "formule", formule: formules[Number(m[1])] });
    else if (m[2] !== undefined) noeuds.push({ type: "gras", enfants: lireLigne(m[2], formules) });
    else if (m[3] !== undefined) ajouter(m[3]);
    else noeuds.push({ type: "italique", enfants: lireLigne(m[5], formules) });
    debut = m.index + m[0].length;
  }
  ajouter(texte.slice(debut));
  return noeuds;
}

/** Sans blocs : pour un titre, un bouton ou un choix. Les retours à la ligne sont gardés. */
export function lireEnLigne(texte: string): Noeud[] {
  const { texte: reste, formules } = extraire(texte);
  return lireLigne(reste, formules);
}

export function lireBlocs(texte: string): Bloc[] {
  const { texte: reste, formules } = extraire(texte);
  const blocs: Bloc[] = [];
  let paragraphe: string[] = [];
  const fermer = () => {
    if (paragraphe.length) blocs.push({ type: "paragraphe", contenu: lireLigne(paragraphe.join("\n"), formules) });
    paragraphe = [];
  };
  let coupure = true;
  for (const ligne of reste.split(/\r?\n/)) {
    if (!ligne.trim() || /^\s*(?:-{3,}|\*{3,}|```\w*)\s*$/.test(ligne)) {
      fermer();
      coupure = true;
      continue;
    }
    const titre = /^\s*#{1,6}\s+(.+?)\s*#*$/.exec(ligne);
    const puce = /^\s*[-*•]\s+(.+)$/.exec(ligne);
    const numero = /^\s*(\d{1,2})[.)]\s+(.+)$/.exec(ligne);
    if (titre) {
      fermer();
      blocs.push({ type: "titre", contenu: lireLigne(titre[1], formules) });
    } else if (puce || numero) {
      fermer();
      const element = lireLigne(puce ? puce[1] : numero![2], formules);
      const dernier = blocs.at(-1);
      // Une ligne vide entre deux éléments ne coupe pas la liste.
      if (dernier?.type === "liste" && dernier.ordonnee === !puce) dernier.elements.push(element);
      else blocs.push({ type: "liste", ordonnee: !puce, debut: numero ? Number(numero[1]) : 1, elements: [element] });
    } else {
      const dernier = blocs.at(-1);
      // La suite d'un élément, écrite en retrait sur la ligne d'après.
      if (!coupure && !paragraphe.length && dernier?.type === "liste" && /^\s{2,}/.test(ligne)) {
        dernier.elements.at(-1)!.push({ type: "texte", texte: "\n" }, ...lireLigne(ligne.trim(), formules));
      } else paragraphe.push(ligne);
    }
    coupure = false;
  }
  fermer();
  return blocs;
}

const aplatir = (noeuds: Noeud[]): string =>
  noeuds
    .map((n) => (n.type === "texte" ? n.texte : n.type === "formule" ? formuleEnClair(n.formule.latex) : aplatir(n.enfants)))
    .join("");

/** Le même texte sans marques ni code de formule. */
export function sansMarques(texte: string): string {
  return aplatir(lireEnLigne(texte));
}
