"use client";

import { useEffect, useRef, useState } from "react";
import { Lightbulb, ListChecks, MessageCircleQuestion, RotateCcw, Send, Sparkles } from "lucide-react";

import { ReponseCitee } from "@/components/carnet/reponse-citee";
import { petitNeutre } from "@/components/ui/boutons";
import { demanderAuCarnet, type Citation, type ReponseCarnet } from "@/lib/api/etude";
import { Eureka } from "@/components/ui/personnages";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

export type Echange = { id: number; question: string; reponse: ReponseCarnet | null; erreur: string | null };

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

const EXEMPLES = [
  "Explique-moi la notion principale du cours.",
  "Quelles sont les définitions à retenir ?",
  "Interroge-moi sur ce cours.",
];
/** Suites d'un appui : après une réponse, puis quand l'IA interroge. */
const SUITES = [
  { label: "Plus simple", message: "Explique plus simplement.", icone: Sparkles },
  { label: "Un exemple", message: "Donne-moi un exemple.", icone: Lightbulb },
  { label: "Interroge-moi", message: "Interroge-moi sur ce point.", icone: ListChecks },
];
const SUITES_QUESTION = [
  { label: "Un indice", message: "Donne-moi un indice.", icone: Lightbulb },
  { label: "Je ne sais pas", message: "Je ne sais pas, explique-moi la réponse.", icone: Sparkles },
];
// Même borne que l'API.
const TOURS_ENVOYES = 3;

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
  const t = useT();
  const [question, setQuestion] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [annonce, setAnnonce] = useState("");
  const formulaire = useRef<HTMLFormElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const liste = useRef<HTMLOListElement>(null);
  const derniere = echanges.at(-1)?.reponse ?? null;
  const interroge = derniere?.interroge === true;
  const restantes = [...echanges].reverse().find((e) => e.reponse?.utilisations_restantes != null)?.reponse
    ?.utilisations_restantes;

  // Le nouveau message, puis sa réponse, restent visibles sans défiler à la main.
  const suivi = `${echanges.length}-${derniere ? "lue" : ""}`;
  const premierSuivi = useRef(suivi);
  useEffect(() => {
    if (premierSuivi.current === suivi) return;
    premierSuivi.current = "";
    const doux = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    liste.current?.lastElementChild?.scrollIntoView?.({ block: "nearest", behavior: doux ? "smooth" : "auto" });
  }, [suivi]);

  async function poser(texte: string) {
    const id = Date.now();
    const historique = echanges
      .flatMap((e) =>
        e.reponse
          ? [{ question: e.question, reponse: e.reponse.reponse, passage_ids: e.reponse.citations.map((c) => c.passage_id) }]
          : [],
      )
      .slice(-TOURS_ENVOYES);
    onEchanges((actuels) => [...actuels, { id, question: texte, reponse: null, erreur: null }]);
    setEnvoi(true);
    setAnnonce(t("Eureka lit vos sources…"));
    try {
      const reponse = await demanderAuCarnet(carnetId, texte, historique);
      onEchanges((actuels) => actuels.map((e) => (e.id === id ? { ...e, reponse } : e)));
      setAnnonce(
        reponse.interroge
          ? t("Eureka vous pose une question.")
          : reponse.trouve ? t("Réponse prête.") : t("Réponse prête : rien trouvé dans vos sources."),
      );
    } catch (cause) {
      const erreur = messageErreur(t, cause);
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-2xl font-bold" id="titre-demander">
            <MessageCircleQuestion className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            {t("Demander à mon cours")}
          </h2>
          {echanges.length > 0 ? (
            <button
              className={petitNeutre}
              disabled={envoi}
              onClick={() => {
                onEchanges(() => []);
                setAnnonce(t("Nouvelle conversation."));
                champ.current?.focus();
              }}
              type="button"
            >
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
              {t("Recommencer")}
            </button>
          ) : null}
        </div>
        {echanges.length === 0 ? (
          <div className="mt-2 flex items-center gap-4">
            <Eureka className="w-20 sm:w-24" />
            <p className="max-w-prose text-slate-700">
              {t("Eureka est une IA. Elle répond à partir de vos sources et cite les passages. Seuls le texte du cours et vos messages lui sont envoyés.")}
            </p>
          </div>
        ) : null}

        {echanges.length === 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {EXEMPLES.map((exemple) => (
              <button
                className="min-h-11 rounded-2xl bg-white px-4 py-2 text-left font-semibold hover:bg-indigo-100"
                key={exemple}
                onClick={() => void poser(exemple)}
                type="button"
              >
                {t(exemple)}</button>
            ))}
          </div>
        ) : (
          <ol aria-label={t("Questions et réponses")} className="mt-4 space-y-4" ref={liste}>
            {echanges.map((echange) => (
              <li className="scroll-mb-72 scroll-mt-28 sm:scroll-mb-48 space-y-2" key={echange.id}>
                <p className="ml-auto w-fit max-w-[85%] whitespace-pre-line break-words rounded-2xl bg-indigo-900 px-4 py-2 text-white">
                  {echange.question}
                </p>
                {echange.reponse ? (
                  <ReponseCitee onCitation={onCitation} reponse={echange.reponse} />
                ) : echange.erreur ? (
                  <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{t(echange.erreur)}</p>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-slate-700">
                    <Eureka active className="w-9" visage />
                    {t("Eureka lit vos sources…")}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}

        {derniere?.trouve ? (
          <div aria-label={t("Continuer")} className="mt-3 flex flex-wrap gap-2" role="group">
            {(interroge ? SUITES_QUESTION : SUITES).map(({ label, message, icone: Icone }) => (
              <button
                className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-sauge px-4 py-2 font-semibold text-slate-900 hover:bg-emerald-200 disabled:opacity-60"
                disabled={envoi}
                key={label}
                onClick={() => void poser(message)}
                type="button"
              >
                <Icone aria-hidden="true" className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
        ) : null}

        <form className="mt-4 flex items-end gap-2" onSubmit={envoyer} ref={formulaire}>
          <label className="sr-only" htmlFor="question-carnet">
            {interroge ? t("Votre réponse") : t("Votre question")}
          </label>
          <textarea
            className="min-h-[2.75rem] max-h-[10lh] w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-600 [field-sizing:content] focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            id="question-carnet"
            maxLength={500}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={touche}
            placeholder={
              interroge ? t("Votre réponse…") : echanges.length ? t("Continuer…") : t("Posez une question…")
            }
            ref={champ}
            rows={1}
            value={question}
          />
          <button
            className="inline-flex min-h-[2.75rem] shrink-0 items-center gap-1.5 rounded-xl bg-indigo-900 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={envoi}
            type="submit"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {interroge ? t("Répondre") : t("Demander")}
          </button>
        </form>
        {restantes != null ? (
          <p className="mt-2 text-sm text-slate-700">
            {t("Il vous reste {0} demande{1} à Eureka aujourd’hui.", restantes, restantes > 1 ? "s" : "")}
          </p>
        ) : null}
        {/* Une seule zone d'annonce pour les lecteurs d'écran. */}
        <p aria-live="polite" className="sr-only" role="status">
          {t(annonce)}</p>
      </section>
    </div>
  );
}
