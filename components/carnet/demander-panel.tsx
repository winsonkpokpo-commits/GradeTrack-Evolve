"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircleQuestion, Send } from "lucide-react";

import { ReponseCitee } from "@/components/carnet/reponse-citee";
import { demanderAuCarnet, type Citation, type ReponseCarnet } from "@/lib/api/etude";

export type Echange = { id: number; question: string; reponse: ReponseCarnet | null; erreur: string | null };

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

const EXEMPLES = ["Explique-moi la notion principale du cours.", "Quelles sont les définitions à retenir ?"];

export function DemanderPanel({
  carnetId,
  echanges,
  onEchanges,
  onCitation,
  aPoser = null,
}: {
  carnetId: string;
  echanges: Echange[];
  onEchanges: (mettreAJour: (actuels: Echange[]) => Echange[]) => void;
  onCitation: (citation: Citation) => void;
  /** Question choisie ailleurs (L'essentiel) : envoyée une fois par `cle`. */
  aPoser?: { cle: number; question: string } | null;
}) {
  const [question, setQuestion] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [annonce, setAnnonce] = useState("");
  const formulaire = useRef<HTMLFormElement>(null);
  const restantes = [...echanges].reverse().find((e) => e.reponse?.utilisations_restantes != null)?.reponse
    ?.utilisations_restantes;

  async function poser(texte: string) {
    const id = Date.now();
    onEchanges((actuels) => [...actuels, { id, question: texte, reponse: null, erreur: null }]);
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

  function envoyer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const texte = question.trim();
    if (!texte || envoi) return;
    setQuestion("");
    void poser(texte);
  }

  const dejaPosee = useRef<number | null>(null);
  useEffect(() => {
    if (!aPoser || dejaPosee.current === aPoser.cle) return;
    dejaPosee.current = aPoser.cle;
    // Une réponse est en route : la question attend dans le champ.
    if (envoi) setQuestion(aPoser.question);
    else void poser(aPoser.question);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une question par clé, rien d'autre ne la relance
  }, [aPoser]);

  function touche(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Entrée envoie, Maj+Entrée va à la ligne ; jamais pendant une composition (IME).
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    formulaire.current?.requestSubmit();
  }

  return (
    <div className="space-y-4">
      <section aria-labelledby="titre-demander" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <h2 className="flex items-center gap-2 text-2xl font-bold" id="titre-demander">
          <MessageCircleQuestion className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          Demander à mon cours
        </h2>
        <p className="mt-1 text-sm text-slate-700">
          L’IA répond uniquement à partir de vos sources et cite les passages utilisés. Seuls le texte du cours et
          votre question lui sont envoyés.
        </p>

        {echanges.length === 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {EXEMPLES.map((exemple) => (
              <button
                className="min-h-11 rounded-2xl bg-white px-4 py-2 text-left font-semibold hover:bg-indigo-100"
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
                <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-indigo-900 px-4 py-2 text-white">
                  {echange.question}
                </p>
                {echange.reponse ? (
                  <ReponseCitee onCitation={onCitation} reponse={echange.reponse} />
                ) : echange.erreur ? (
                  <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{echange.erreur}</p>
                ) : (
                  <p className="text-sm text-slate-700">L’IA lit vos sources…</p>
                )}
              </li>
            ))}
          </ol>
        )}

        <form className="mt-4 flex items-end gap-2" onSubmit={envoyer} ref={formulaire}>
          <label className="sr-only" htmlFor="question-carnet">
            Votre question
          </label>
          <textarea
            className="min-h-[2.75rem] max-h-[10lh] w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-600 [field-sizing:content] focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            id="question-carnet"
            maxLength={500}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={touche}
            placeholder="Posez une question sur votre cours…"
            rows={1}
            value={question}
          />
          <button
            className="inline-flex min-h-[2.75rem] shrink-0 items-center gap-1.5 rounded-xl bg-indigo-900 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={envoi}
            type="submit"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Demander
          </button>
        </form>
        {restantes != null ? (
          <p className="mt-2 text-sm text-slate-700">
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
