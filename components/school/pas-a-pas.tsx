"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, CircleX } from "lucide-react";

import { boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { TexteEnLigne, TexteRiche } from "@/components/ui/texte-riche";
import type { EtapeVue } from "@/lib/api/rattrapage";
import { useT } from "@/lib/langue/contexte";

/**
 * Une idée à la fois : lire le rappel, suivre l'exemple, répondre, savoir tout de suite.
 * Un mauvais choix s'écarte et l'élève réessaie ; seul le premier essai est rendu.
 */
export function PasAPas({
  etapes,
  envoi,
  onQuitter,
  onFini,
}: {
  /** `titre` : l’idée de l’étape, quand elle a un nom. */
  etapes: (EtapeVue & { titre?: string })[];
  envoi: boolean;
  onQuitter: () => void;
  /** Le premier essai de chaque étape, dans l'ordre. */
  onFini: (premiers: { question_id: string; choix: number }[]) => void;
}) {
  const t = useT();
  const [numero, setNumero] = useState(0);
  // Les choix touchés à chaque étape, dans l'ordre.
  const [essais, setEssais] = useState<number[][]>(() => etapes.map(() => []));
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => titre.current?.focus(), [numero]);

  const etape = etapes[numero];
  const touches = essais[numero];
  const trouve = touches.includes(etape.bonne);
  const derniere = numero === etapes.length - 1;

  const toucher = (choix: number) => setEssais((tous) => tous.map((l, n) => (n === numero ? [...l, choix] : l)));

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h3 className="text-lg font-bold outline-none" ref={titre} tabIndex={-1}>
        {t("Étape {0} sur {1}", numero + 1, etapes.length)}
        {etape.titre ? <span className="block text-2xl"><TexteEnLigne texte={etape.titre} /></span> : null}
      </h3>
      <progress aria-label={t("Avancement de la séance")} className="block w-full" max={etapes.length} value={numero + (trouve ? 1 : 0)} />

      <div className="rounded-2xl bg-sauge p-5 text-lg leading-8 text-indigo-900">
        <h4 className="font-bold">{t("L’idée")}</h4>
        <TexteRiche texte={etape.rappel} />
      </div>
      <div className="rounded-2xl bg-white p-5 leading-7 text-indigo-900">
        <h4 className="text-lg font-bold">{t("Un exemple")}</h4>
        <TexteRiche texte={etape.exemple} />
      </div>

      <div className="space-y-3 rounded-2xl bg-indigo-900 p-5 text-white">
        <h4 className="font-bold text-indigo-100">{t("À vous")}</h4>
        <p className="text-xl font-semibold leading-8" id="pas-question"><TexteEnLigne texte={etape.enonce} /></p>
        <div aria-labelledby="pas-question" className="grid gap-3 sm:grid-cols-2" role="group">
          {etape.choix.map((c, i) => {
            const juste = trouve && i + 1 === etape.bonne;
            const faux = touches.includes(i + 1) && i + 1 !== etape.bonne;
            return (
              <button
                className={`flex min-h-14 items-center gap-3 rounded-2xl border-2 p-3 text-left font-semibold text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${juste ? "border-sauge bg-sauge" : faux ? "border-red-200 bg-red-100" : "border-white bg-white enabled:hover:bg-indigo-100"}`}
                disabled={trouve || faux}
                key={i}
                onClick={() => toucher(i + 1)}
                type="button"
              >
                {juste ? <CheckCircle2 aria-hidden="true" className="h-6 w-6 shrink-0" /> : null}
                {faux ? <CircleX aria-hidden="true" className="h-6 w-6 shrink-0 text-red-800" /> : null}
                <span className="min-w-0 break-words"><TexteEnLigne texte={c} /></span>
                {faux ? <span className="sr-only">{t("(faux)")}</span> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div aria-live="polite" className="empty:hidden">
        {trouve ? (
          <div className="rounded-2xl bg-sauge p-5 leading-7 text-indigo-900">
            <p className="text-lg font-bold">{touches.length === 1 ? t("Juste, du premier coup !") : t("Vous avez trouvé !")}</p>
            <TexteRiche texte={etape.explication} />
          </div>
        ) : touches.length ? (
          <p className="rounded-2xl bg-sable p-5 font-semibold text-indigo-900">
            {t("Pas encore. Relisez l’idée et l’exemple, puis réessayez.")}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap justify-between gap-2">
        <button className={boutonNeutre} disabled={envoi} onClick={onQuitter} type="button">{t("Plus tard")}</button>
        {trouve ? (
          <button
            className={boutonPrincipal}
            disabled={envoi}
            onClick={() =>
              derniere
                ? onFini(etapes.map((x, n) => ({ question_id: x.question_id, choix: essais[n][0] })))
                : setNumero(numero + 1)
            }
            type="button"
          >
            {derniere ? (envoi ? t("Envoi…") : t("Terminer")) : t("Continuer")}
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
