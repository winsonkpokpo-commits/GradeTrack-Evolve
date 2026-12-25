"use client";

import { useMemo, useState } from "react";
import { RotateCcw, TrendingDown, TrendingUp } from "lucide-react";

import type { MatiereOption, NoteDetail } from "@/lib/api/notes";
import { jourIso, moyennePonderee, type NoteCalculable } from "@/lib/notes/periodes";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";

type WhatIfSimulatorProps = {
  matieres: MatiereOption[];
  notes: NoteDetail[];
  moyenneActuelle: number | null;
  /** Même règle que la moyenne affichée. */
  calculerGenerale?: (notes: NoteCalculable[]) => number | null;
  /** Période affichée, où tombe la note imaginée ; sinon sa date décide. */
  trimestreId?: string | null;
};

const nombreFr = parLocale((locale) => new Intl.NumberFormat(locale, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}));

export function WhatIfSimulator({
  matieres,
  notes,
  moyenneActuelle,
  calculerGenerale = moyennePonderee,
  trimestreId = null,
}: WhatIfSimulatorProps) {
  const t = useT();
  const [matiereId, setMatiereId] = useState<string>(matieres[0]?.id ?? "");
  const [noteSimulee, setNoteSimulee] = useState<number>(15);
  const [coefSimule, setCoefSimule] = useState<number>(2);

  const selectedMatiereId = matieres.some((m) => m.id === matiereId)
    ? matiereId
    : (matieres[0]?.id ?? "");

  const simulation = useMemo(() => {
    const noteFictive = {
      trimestreId,
      dateEvaluation: jourIso(),
      valeur: Math.max(0, Math.min(20, Number.isFinite(noteSimulee) ? noteSimulee : 0)),
      coefficient: Math.max(0.5, Number.isFinite(coefSimule) ? coefSimule : 1),
    };
    const notesAvecSimulation = [...notes, noteFictive];
    const nouvelleGenerale = calculerGenerale(notesAvecSimulation);

    const notesMatiere = notes.filter((n) => n.matiereId === selectedMatiereId);
    const moyenneMatiereAvant = moyennePonderee(notesMatiere);
    const moyenneMatiereApres = moyennePonderee([...notesMatiere, noteFictive]);

    const deltaGeneral =
      moyenneActuelle !== null && nouvelleGenerale !== null
        ? nouvelleGenerale - moyenneActuelle
        : null;

    return {
      nouvelleGenerale,
      moyenneMatiereAvant,
      moyenneMatiereApres,
      deltaGeneral,
    };
  }, [calculerGenerale, coefSimule, moyenneActuelle, noteSimulee, notes, selectedMatiereId, trimestreId]);

  const deltaPositif = (simulation.deltaGeneral ?? 0) >= 0;

  return (
    <section
      aria-labelledby="what-if-title"
      className="rounded-3xl bg-sable p-5 sm:p-7"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div>
            <h2
              id="what-if-title"
              className="text-2xl font-bold"
            >
              {t("Et si j’avais…")}
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              {t("L’effet d’une prochaine note sur votre moyenne.")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setNoteSimulee(15);
            setCoefSimule(2);
          }}
          aria-label={t("Réinitialiser la simulation")}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 transition hover:bg-white hover:text-indigo-900"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 space-y-3.5">
        {matieres.length > 0 ? (
          <div>
            <label
              htmlFor="sim-matiere"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              {t("Matière")}
            </label>
            <select
              id="sim-matiere"
              value={selectedMatiereId}
              onChange={(e) => setMatiereId(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
            >
              {matieres.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(m.nom)}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="grid gap-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-sm">
              <label htmlFor="sim-note" className="font-medium text-slate-700">
                {t("Note")}
              </label>
              <span className="font-bold tabular-nums text-slate-900">
                {noteSimulee.toLocaleString(t.locale)} / 20
              </span>
            </div>
            <input
              id="sim-note"
              type="range"
              min="0"
              max="20"
              step="0.5"
              value={noteSimulee}
              onChange={(e) => setNoteSimulee(Number(e.target.value))}
              className="h-8 w-full"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-sm">
              <label htmlFor="sim-coef" className="font-medium text-slate-700">
                {t("Coefficient")}
              </label>
              <span className="font-bold tabular-nums text-slate-800">
                ×{coefSimule}</span>
            </div>
            <input
              id="sim-coef"
              type="range"
              min="0.5"
              max="5"
              step="0.5"
              value={coefSimule}
              onChange={(e) => setCoefSimule(Number(e.target.value))}
              className="h-8 w-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[10, 12, 14, 16, 18].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setNoteSimulee(preset)}
              className={`min-h-9 rounded-lg px-2.5 text-sm font-semibold tabular-nums transition ${
                noteSimulee === preset
                  ? "bg-indigo-700 text-white"
                  : "bg-slate-100 text-slate-800 hover:bg-slate-200"
              }`}
            >
              {preset}/20
            </button>
          ))}
        </div>
      </div>

      {/* Simulation readout */}
      <div className="mt-4 rounded-xl bg-indigo-50 p-4 text-slate-900">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-slate-700">{t("Votre moyenne deviendrait")}</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums">
                {simulation.nouvelleGenerale === null
                  ? "—"
                  : `${nombreFr(t).format(simulation.nouvelleGenerale)} / 20`}
              </span>
            </div>
          </div>

          {simulation.deltaGeneral !== null ? (
            <span
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                deltaPositif
                  ? "bg-emerald-100 text-emerald-900"
                  : "bg-amber-100 text-amber-950"
              }`}
            >
              {deltaPositif ? (
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t("{0}{1} pts", simulation.deltaGeneral >= 0 ? "+" : "", nombreFr(t).format(simulation.deltaGeneral))}
            </span>
          ) : null}
        </div>

        {selectedMatiereId && simulation.moyenneMatiereApres !== null ? (
          <p className="mt-2.5 border-t border-indigo-200 pt-2.5 text-sm text-slate-700">
            {t("En")}{" "}
            <span className="font-semibold text-slate-900">
              {t(matieres.find((m) => m.id === selectedMatiereId)?.nom ?? "")}
            </span>
            {t(", de")}{" "}
            <span className="tabular-nums">
              {simulation.moyenneMatiereAvant === null
                ? t("aucune note")
                : `${nombreFr(t).format(simulation.moyenneMatiereAvant)}`}
            </span>{" "}{t("à")}{" "}
            <span className="font-semibold tabular-nums text-slate-900">
              {nombreFr(t).format(simulation.moyenneMatiereApres)} / 20
            </span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
