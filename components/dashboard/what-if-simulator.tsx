"use client";

import { useMemo, useState } from "react";
import { Calculator, RotateCcw, TrendingDown, TrendingUp } from "lucide-react";

import type { MatiereOption, NoteDetail } from "@/lib/api/notes";

type WhatIfSimulatorProps = {
  matieres: MatiereOption[];
  notes: NoteDetail[];
  moyenneActuelle: number | null;
};

const nombreFr = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function calculerMoyenne(liste: { valeur: number; coefficient: number }[]): number | null {
  const totalCoef = liste.reduce((acc, item) => acc + item.coefficient, 0);
  if (totalCoef <= 0) return null;
  return (
    liste.reduce((acc, item) => acc + item.valeur * item.coefficient, 0) /
    totalCoef
  );
}

export function WhatIfSimulator({
  matieres,
  notes,
  moyenneActuelle,
}: WhatIfSimulatorProps) {
  const [matiereId, setMatiereId] = useState<string>(matieres[0]?.id ?? "");
  const [noteSimulee, setNoteSimulee] = useState<number>(15);
  const [coefSimule, setCoefSimule] = useState<number>(2);

  const selectedMatiereId = matieres.some((m) => m.id === matiereId)
    ? matiereId
    : (matieres[0]?.id ?? "");

  const simulation = useMemo(() => {
    const noteFictive = {
      valeur: Math.max(0, Math.min(20, Number.isFinite(noteSimulee) ? noteSimulee : 0)),
      coefficient: Math.max(0.5, Number.isFinite(coefSimule) ? coefSimule : 1),
    };
    const notesAvecSimulation = [...notes, noteFictive];
    const nouvelleGenerale = calculerMoyenne(notesAvecSimulation);

    const notesMatiere = notes.filter((n) => n.matiereId === selectedMatiereId);
    const moyenneMatiereAvant = calculerMoyenne(notesMatiere);
    const moyenneMatiereApres = calculerMoyenne([...notesMatiere, noteFictive]);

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
  }, [coefSimule, moyenneActuelle, noteSimulee, notes, selectedMatiereId]);

  const deltaPositif = (simulation.deltaGeneral ?? 0) >= 0;

  return (
    <section
      aria-labelledby="what-if-title"
      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-cyan-300">
            <Calculator className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="what-if-title"
              className="text-sm font-semibold text-slate-900"
            >
              Simulateur d’impact « Et si… »
            </h2>
            <p className="text-xs text-slate-500">
              Testez l’effet d’une prochaine évaluation sur votre moyenne
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setNoteSimulee(15);
            setCoefSimule(2);
          }}
          aria-label="Réinitialiser la simulation"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 space-y-3.5">
        {matieres.length > 0 ? (
          <div>
            <label
              htmlFor="sim-matiere"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Matière ciblée
            </label>
            <select
              id="sim-matiere"
              value={selectedMatiereId}
              onChange={(e) => setMatiereId(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
            >
              {matieres.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nom}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="sim-note" className="font-medium text-slate-600">
                Note simulée
              </label>
              <span className="font-bold tabular-nums text-indigo-600">
                {noteSimulee.toFixed(1)} / 20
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
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="sim-coef" className="font-medium text-slate-600">
                Coefficient
              </label>
              <span className="font-bold tabular-nums text-slate-800">
                ×{coefSimule}
              </span>
            </div>
            <input
              id="sim-coef"
              type="range"
              min="0.5"
              max="5"
              step="0.5"
              value={coefSimule}
              onChange={(e) => setCoefSimule(Number(e.target.value))}
              className="w-full accent-cyan-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[10, 12, 14, 16, 18].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setNoteSimulee(preset)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                noteSimulee === preset
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {preset}/20
            </button>
          ))}
        </div>
      </div>

      {/* Simulation readout */}
      <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-950 p-4 text-white">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Moyenne générale projetée</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums text-white">
                {simulation.nouvelleGenerale === null
                  ? "—"
                  : `${nombreFr.format(simulation.nouvelleGenerale)} / 20`}
              </span>
            </div>
          </div>

          {simulation.deltaGeneral !== null ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                deltaPositif
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30"
                  : "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30"
              }`}
            >
              {deltaPositif ? (
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {simulation.deltaGeneral >= 0 ? "+" : ""}
              {nombreFr.format(simulation.deltaGeneral)} pts
            </span>
          ) : null}
        </div>

        {selectedMatiereId && simulation.moyenneMatiereApres !== null ? (
          <p className="mt-2.5 border-t border-slate-800 pt-2.5 text-xs text-slate-300">
            En{" "}
            <span className="font-semibold text-white">
              {matieres.find((m) => m.id === selectedMatiereId)?.nom}
            </span>{" "}
            :{" "}
            <span className="tabular-nums text-slate-400">
              {simulation.moyenneMatiereAvant === null
                ? "aucune note"
                : `${nombreFr.format(simulation.moyenneMatiereAvant)}`}
            </span>{" "}
            →{" "}
            <span className="font-semibold tabular-nums text-cyan-300">
              {nombreFr.format(simulation.moyenneMatiereApres)} / 20
            </span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
