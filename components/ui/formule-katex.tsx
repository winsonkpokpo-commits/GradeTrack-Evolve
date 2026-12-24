import katex from "katex";

import "katex/dist/katex.min.css";

import type { Formule } from "@/lib/texte/riche";
import { formuleEnClair } from "@/lib/texte/formule";

/** Dessin de la formule. Chargé seulement quand une page en contient une. */
export default function FormuleKatex({ latex, bloc }: Formule) {
  let html: string;
  try {
    // `trust` reste à false : ni lien ni HTML ne peut entrer par une formule.
    html = katex.renderToString(latex, { displayMode: bloc, throwOnError: true, strict: "ignore", maxExpand: 100 });
  } catch {
    return <span>{formuleEnClair(latex)}</span>;
  }
  return (
    <span
      className={bloc ? "block max-w-full overflow-x-auto overflow-y-hidden py-1" : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
