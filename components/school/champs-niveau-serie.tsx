"use client";

import { useState } from "react";

import { aUneSerie, NIVEAUX, SERIES } from "@/lib/ecole/benin";
import { useT } from "@/lib/langue/contexte";

/**
 * Niveau (liste) et série (boutons radio, second cycle seulement) d'une classe.
 * Les valeurs partent dans le formulaire parent sous `nomNiveau` et `nomSerie`.
 */
export function ChampsNiveauSerie({
  idPrefixe,
  nomNiveau,
  nomSerie,
  classeChamp,
}: {
  idPrefixe: string;
  nomNiveau: string;
  nomSerie: string;
  classeChamp: string;
}) {
  const t = useT();
  const [niveau, setNiveau] = useState("");

  return (
    <>
      <div>
        <label htmlFor={`${idPrefixe}-niveau`} className="mb-1.5 block text-sm font-medium text-slate-700">
          {t("Niveau")}
        </label>
        <select
          id={`${idPrefixe}-niveau`}
          name={nomNiveau}
          required
          value={niveau}
          onChange={(event) => setNiveau(event.target.value)}
          className={classeChamp}
        >
          <option value="" disabled>
            {t("Choisir un niveau")}
          </option>
          {NIVEAUX.map((valeur) => (
            <option key={valeur} value={valeur}>
              {t(valeur)}</option>
          ))}
        </select>
      </div>
      {aUneSerie(niveau) ? (
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium text-slate-700">{t("Série")}</legend>
          <div className="flex flex-wrap gap-2">
            {SERIES.map((serie, index) => (
              <label
                key={serie}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-900"
              >
                <input
                  type="radio"
                  name={nomSerie}
                  value={serie}
                  required={index === 0}
                  className="accent-indigo-600"
                />
                {serie}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </>
  );
}
