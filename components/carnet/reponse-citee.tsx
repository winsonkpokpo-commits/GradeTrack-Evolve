"use client";

import { TexteRiche } from "@/components/ui/texte-riche";
import { segmentsReponse, type Citation, type ReponseCarnet } from "@/lib/api/etude";
import { useT } from "@/lib/langue/contexte";

/** Réponse de l'IA où chaque renvoi `[n]` ouvre le passage cité. */
export function ReponseCitee({
  reponse,
  onCitation,
}: {
  reponse: ReponseCarnet;
  onCitation?: (citation: Citation) => void;
}) {
  const t = useT();
  return (
    <div
      className={`rounded-2xl p-4 leading-7 ${
        reponse.trouve ? "bg-white text-slate-900" : "bg-amber-50 text-amber-900"
      }`}
    >
      <TexteRiche
        texte={reponse.reponse}
        feuille={(texte) => segmentsReponse(texte, reponse.citations).map((segment, index) =>
          "texte" in segment ? (
            <span key={index}>{segment.texte}</span>
          ) : onCitation ? (
            <button
              aria-label={t("Source {0} : {1}, passage {2}", segment.citation.numero, segment.citation.source_titre, segment.citation.ordre)}
              className="mx-0.5 inline-flex min-w-5 items-center justify-center rounded-md bg-indigo-100 px-1 align-baseline text-xs font-semibold text-indigo-800 hover:bg-indigo-200"
              key={index}
              onClick={() => onCitation(segment.citation)}
              type="button"
            >
              {segment.citation.numero}
            </button>
          ) : (
            <span className="mx-0.5 text-xs font-semibold text-indigo-800" key={index}>
              [{segment.citation.numero}]
            </span>
          ),
        )}
      />
      {reponse.citations.length > 0 ? (
        <ol aria-label={t("Passages du cours")} className="mt-3 flex flex-wrap gap-2 text-sm">
          {reponse.citations.map((citation) => (
            <li key={citation.numero}>
              {onCitation ? (
                <button
                  className="min-h-9 rounded-lg bg-indigo-50 px-3 py-1.5 text-left font-semibold text-indigo-800 hover:bg-indigo-100"
                  onClick={() => onCitation(citation)}
                  type="button"
                >
                  {t("[{0}] {1}, passage {2}", citation.numero, citation.source_titre, citation.ordre)}
                </button>
              ) : (
                <span>
                  {t("[{0}] {1}, passage {2}", citation.numero, citation.source_titre, citation.ordre)}
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
