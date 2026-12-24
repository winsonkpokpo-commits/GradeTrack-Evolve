import katex from "katex";

import "katex/dist/katex.min.css";

import type { Formule } from "@/lib/texte/riche";
import { formuleEnClair } from "@/lib/texte/formule";

/** Dessin de la formule. Chargé seulement quand une page en contient une. */
export default function FormuleKatex({ latex, bloc }: Formule) {
  let html: string;
  try {
    // `trust` reste à false : ni lien ni HTML ne peut entrer par une formule.
    // Dans une phrase, les fractions gardent leur grande taille : elles se lisent sur un téléphone.
    html = katex.renderToString(bloc ? latex : `\\displaystyle ${latex}`, { displayMode: bloc, throwOnError: true, strict: "ignore", maxExpand: 100 });
  } catch {
    return <span>{formuleEnClair(latex)}</span>;
  }
  // Une formule courte ne se coupe pas en fin de ligne ; une longue doit pouvoir le faire.
  const courte = formuleEnClair(latex).length <= 24;
  return (
    <span
      className={bloc ? "block max-w-full overflow-x-auto overflow-y-hidden py-1" : `[&_.base]:my-1 ${courte ? "whitespace-nowrap" : ""}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
