"use client";

import { useState } from "react";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";

const QUESTION = "Quel gaz est plus abondant dans l’air expiré que dans l’air inspiré\u00a0?";
const REPONSES = ["Le dioxygène", "Le dioxyde de carbone", "L’azote"];
const BONNE = 1;

/** Une vraie question, à laquelle on répond sans compte. */
export function EssaiQuiz() {
  const t = useT();
  const [choix, setChoix] = useState<number | null>(null);
  return (
    <div className="flex flex-1 flex-col justify-center rounded-2xl bg-white p-5 sm:p-6">
      <p className="text-balance text-lg font-semibold leading-snug sm:text-xl" id="essai-question">
        {t(QUESTION)}</p>
      <div aria-labelledby="essai-question" className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap" role="group">
        {REPONSES.map((reponse, n) => (
          <button
            aria-pressed={choix === n}
            className={`min-h-12 rounded-xl border px-4 font-semibold transition-colors ${
              choix !== n
                ? "border-slate-500 bg-white hover:border-indigo-900 hover:bg-indigo-50"
                : n === BONNE
                  ? "border-sauge-fonce bg-sauge-fonce text-white"
                  : "border-rose-700 bg-rose-50 text-rose-900"
            }`}
            key={reponse}
            onClick={() => setChoix(n)}
            type="button"
          >
            {t(reponse)}</button>
        ))}
      </div>
      <p className="mt-3 min-h-6 font-semibold" role="status">
        {choix === null
          ? ""
          : choix === BONNE
            ? t("Exact. L’air expiré contient bien plus de dioxyde de carbone.")
            : t("Pas tout à fait. Essayez encore.")}
      </p>
    </div>
  );
}

const deuxDecimales = parLocale((locale) => new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Trois curseurs, une moyenne : interrogations, devoirs et composition comptent autant. */
export function EssaiMoyenne() {
  const t = useT();
  const [notes, setNotes] = useState([12, 9, 14]);
  return (
    <>
      <div className="space-y-4">
        {[t("Interrogations"), t("Devoirs"), t("Composition")].map((nom, n) => (
          <label className="block font-semibold" key={nom}>
            <span className="flex justify-between">
              {nom}
              <span className="tabular-nums">{notes[n].toLocaleString(t.locale)}</span>
            </span>
            <input
              className="mt-1 h-7 w-full cursor-pointer"
              max={20}
              min={0}
              onChange={(e) => {
                const valeur = Number(e.target.value);
                setNotes((avant) => avant.map((v, i) => (i === n ? valeur : v)));
              }}
              step={0.5}
              type="range"
              value={notes[n]}
            />
          </label>
        ))}
      </div>
      <p className="mt-auto flex items-baseline gap-2 pt-4">
        <output className="font-titre text-6xl font-bold tabular-nums tracking-tighter">
          {deuxDecimales(t).format(notes.reduce((a, b) => a + b, 0) / 3)}
        </output>
        {t("/20 dans la matière")}
      </p>
    </>
  );
}
