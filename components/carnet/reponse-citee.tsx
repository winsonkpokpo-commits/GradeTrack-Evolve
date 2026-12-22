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
      className={`rounded-xl p-4 text-sm leading-6 ${
        reponse.trouve ? "bg-slate-50 text-slate-800" : "bg-amber-50 text-amber-900"
      }`}
    >
      <p className="whitespace-pre-line">
        {segmentsReponse(reponse.reponse, reponse.citations).map((segment, index) =>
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
      </p>
      {reponse.citations.length > 0 ? (
        <ol className="mt-3 space-y-1 border-t border-slate-200 pt-2 text-xs text-slate-600">
          {reponse.citations.map((citation) => (
            <li key={citation.numero}>
              {onCitation ? (
                <button
                  className="text-left hover:text-indigo-700 hover:underline"
                  onClick={() => onCitation(citation)}
                  type="button"
                >
                  [{citation.numero}] {citation.source_titre} · passage {citation.ordre}
                </button>
              ) : (
                <span>
                  [{citation.numero}] {citation.source_titre} · passage {citation.ordre}
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
