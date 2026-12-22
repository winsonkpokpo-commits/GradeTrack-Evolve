"use client";

import { useRef, useState } from "react";
import { MessageCircleQuestion, Send } from "lucide-react";

import { demanderAuCarnet, segmentsReponse, type Citation, type ReponseCarnet } from "@/lib/api/etude";

export type Echange = { id: number; question: string; reponse: ReponseCarnet | null; erreur: string | null };

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

const EXEMPLES = ["Explique-moi la notion principale du cours.", "Quelles sont les définitions à retenir ?"];

function Reponse({ reponse, onCitation }: { reponse: ReponseCarnet; onCitation: (c: Citation) => void }) {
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
          ) : (
            <button
              aria-label={`Source ${segment.citation.numero} : ${segment.citation.source_titre}, passage ${segment.citation.ordre}`}
              className="mx-0.5 inline-flex min-w-5 items-center justify-center rounded-md bg-indigo-100 px-1 align-baseline text-xs font-semibold text-indigo-800 hover:bg-indigo-200"
              key={index}
              onClick={() => onCitation(segment.citation)}
              type="button"
            >
              {segment.citation.numero}
            </button>
          ),
        )}
      </p>
      {reponse.citations.length > 0 ? (
        <ol className="mt-3 space-y-1 border-t border-slate-200 pt-2 text-xs text-slate-600">
          {reponse.citations.map((citation) => (
            <li key={citation.numero}>
              <button
                className="text-left hover:text-indigo-700 hover:underline"
                onClick={() => onCitation(citation)}
                type="button"
              >
                [{citation.numero}] {citation.source_titre} · passage {citation.ordre}
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

export function DemanderPanel({
  carnetId,
  echanges,
  onEchanges,
  onCitation,
}: {
  carnetId: string;
  echanges: Echange[];
  onEchanges: (mettreAJour: (actuels: Echange[]) => Echange[]) => void;
  onCitation: (citation: Citation) => void;
}) {
  const [question, setQuestion] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [annonce, setAnnonce] = useState("");
  const formulaire = useRef<HTMLFormElement>(null);
  const restantes = [...echanges].reverse().find((e) => e.reponse?.utilisations_restantes != null)?.reponse
    ?.utilisations_restantes;

  async function envoyer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const texte = question.trim();
    if (!texte || envoi) return;
    const id = Date.now();
    onEchanges((actuels) => [...actuels, { id, question: texte, reponse: null, erreur: null }]);
    setQuestion("");
    setEnvoi(true);
    setAnnonce("L’IA lit vos sources…");
    try {
      const reponse = await demanderAuCarnet(carnetId, texte);
      onEchanges((actuels) => actuels.map((e) => (e.id === id ? { ...e, reponse } : e)));
      setAnnonce(reponse.trouve ? "Réponse prête." : "Réponse prête : rien trouvé dans vos sources.");
    } catch (cause) {
      const erreur = messageErreur(cause);
      onEchanges((actuels) => actuels.map((e) => (e.id === id ? { ...e, erreur } : e)));
      setAnnonce(erreur);
    } finally {
      setEnvoi(false);
    }
  }

  function touche(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Entrée envoie, Maj+Entrée va à la ligne ; jamais pendant une composition (IME).
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    formulaire.current?.requestSubmit();
  }

  return (
    <div className="space-y-4">
      <section aria-labelledby="titre-demander" className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900" id="titre-demander">
          <MessageCircleQuestion className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          Demander à mon cours
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          L’IA répond uniquement à partir de vos sources et cite les passages utilisés. Seuls le texte du cours et
          votre question lui sont envoyés.
        </p>

        {echanges.length === 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {EXEMPLES.map((exemple) => (
              <button
                className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                key={exemple}
                onClick={() => setQuestion(exemple)}
                type="button"
              >
                {exemple}
              </button>
            ))}
          </div>
        ) : (
          <ol aria-label="Questions et réponses" className="mt-4 space-y-4">
            {echanges.map((echange) => (
              <li className="space-y-2" key={echange.id}>
                <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-indigo-600 px-3 py-2 text-sm text-white">
                  {echange.question}
                </p>
                {echange.reponse ? (
                  <Reponse onCitation={onCitation} reponse={echange.reponse} />
                ) : echange.erreur ? (
                  <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{echange.erreur}</p>
                ) : (
                  <p className="text-sm text-slate-500">L’IA lit vos sources…</p>
                )}
              </li>
            ))}
          </ol>
        )}

        <form className="mt-4 flex items-end gap-2" onSubmit={(event) => void envoyer(event)} ref={formulaire}>
          <label className="sr-only" htmlFor="question-carnet">
            Votre question
          </label>
          <textarea
            className="min-h-[2.75rem] max-h-[10lh] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 [field-sizing:content] focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            id="question-carnet"
            maxLength={500}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={touche}
            placeholder="Posez une question sur votre cours…"
            rows={1}
            value={question}
          />
          <button
            className="inline-flex min-h-[2.75rem] shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={envoi}
            type="submit"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Demander
          </button>
        </form>
        {restantes != null ? (
          <p className="mt-2 text-xs text-slate-500">
            Il vous reste {restantes} utilisation{restantes > 1 ? "s" : ""} de l’IA aujourd’hui.
          </p>
        ) : null}
        {/* Une seule zone d'annonce pour les lecteurs d'écran. */}
        <p aria-live="polite" className="sr-only" role="status">
          {annonce}
        </p>
      </section>
    </div>
  );
}
