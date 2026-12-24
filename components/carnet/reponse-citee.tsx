import { TexteRiche } from "@/components/ui/texte-riche";
import { segmentsReponse, type Citation, type ReponseCarnet } from "@/lib/api/etude";

/** Réponse de l'IA où chaque renvoi `[n]` ouvre le passage cité. */
export function ReponseCitee({
  reponse,
  onCitation,
}: {
  reponse: ReponseCarnet;
  onCitation?: (citation: Citation) => void;
}) {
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
              aria-label={`Source ${segment.citation.numero} : ${segment.citation.source_titre}, passage ${segment.citation.ordre}`}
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
        <ol aria-label="Passages du cours" className="mt-3 flex flex-wrap gap-2 text-sm">
          {reponse.citations.map((citation) => (
            <li key={citation.numero}>
              {onCitation ? (
                <button
                  className="min-h-9 rounded-lg bg-indigo-50 px-3 py-1.5 text-left font-semibold text-indigo-800 hover:bg-indigo-100"
                  onClick={() => onCitation(citation)}
                  type="button"
                >
                  [{citation.numero}] {citation.source_titre}, passage {citation.ordre}
                </button>
              ) : (
                <span>
                  [{citation.numero}] {citation.source_titre}, passage {citation.ordre}
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
