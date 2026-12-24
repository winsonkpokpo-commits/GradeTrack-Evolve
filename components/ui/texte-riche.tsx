import { Fragment, lazy, Suspense, type ReactNode } from "react";

import { formuleEnClair } from "@/lib/texte/formule";
import { lireBlocs, lireEnLigne, type Formule, type Noeud } from "@/lib/texte/riche";

const FormuleEnClair = ({ latex }: Formule) => <span>{formuleEnClair(latex)}</span>;
// Sans réseau, la formule reste lisible en signes simples.
const FormuleDessinee = lazy(() => import("@/components/ui/formule-katex").catch(() => ({ default: FormuleEnClair })));

type Feuille = (texte: string) => ReactNode;

function rendre(noeuds: Noeud[], feuille: Feuille): ReactNode {
  return noeuds.map((noeud, n) => {
    if (noeud.type === "texte") return <Fragment key={n}>{feuille(noeud.texte)}</Fragment>;
    if (noeud.type === "gras") return <strong key={n}>{rendre(noeud.enfants, feuille)}</strong>;
    if (noeud.type === "italique") return <em key={n}>{rendre(noeud.enfants, feuille)}</em>;
    return <FormuleSeule key={n} {...noeud.formule} />;
  });
}

export function FormuleSeule(formule: Formule) {
  return (
    <Suspense fallback={<FormuleEnClair {...formule} />}>
      <FormuleDessinee {...formule} />
    </Suspense>
  );
}

/** Gras et formules, sans blocs : dans un titre, un bouton, un choix de quiz. */
export function TexteEnLigne({ texte }: { texte: string }) {
  return <>{rendre(lireEnLigne(texte), (t) => t)}</>;
}

/** Réponse complète : paragraphes, listes, gras et formules. `feuille` rend le texte simple (renvois). */
export function TexteRiche({ texte, feuille = (t) => t }: { texte: string; feuille?: Feuille }) {
  return (
    <div className="space-y-2 break-words">
      {lireBlocs(texte).map((bloc, n) => {
        if (bloc.type === "liste") {
          const Liste = bloc.ordonnee ? "ol" : "ul";
          return (
            <Liste
              className={`space-y-1 pl-6 ${bloc.ordonnee ? "list-decimal" : "list-disc"}`}
              key={n}
              start={bloc.ordonnee ? bloc.debut : undefined}
            >
              {bloc.elements.map((element, i) => (
                <li className="whitespace-pre-line" key={i}>
                  {rendre(element, feuille)}
                </li>
              ))}
            </Liste>
          );
        }
        return (
          <p className={`whitespace-pre-line ${bloc.type === "titre" ? "font-bold" : ""}`} key={n}>
            {rendre(bloc.contenu, feuille)}
          </p>
        );
      })}
    </div>
  );
}
