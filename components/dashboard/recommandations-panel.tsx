"use client";

import { useCallback, useEffect, useState } from "react";

import {
  fetchRecommandations,
  genererRecommandations,
  type Recommandation,
} from "@/lib/api/recommandations";

const libellesPriorite: Record<Recommandation["priorite"], string> = {
  basse: "Priorité basse",
  normale: "Priorité normale",
  haute: "Priorité haute",
};

export function RecommandationsPanel() {
  const [recommandations, setRecommandations] = useState<
    Recommandation[] | null
  >(null);
  const [chargement, setChargement] = useState(true);
  const [generationEnCours, setGenerationEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const chargerRecommandations = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    setMessage(null);
    try {
      setRecommandations(await fetchRecommandations());
    } catch (cause: unknown) {
      setErreur(
        cause instanceof Error
          ? cause.message
          : "Le chargement des recommandations a échoué.",
      );
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void chargerRecommandations();
  }, [chargerRecommandations]);

  async function lancerGeneration() {
    setGenerationEnCours(true);
    setErreur(null);
    setMessage(null);
    try {
      const nouvelles = await genererRecommandations();
      const actualisees = await fetchRecommandations();
      setRecommandations(actualisees);
      setMessage(
        nouvelles.length > 0
          ? `${nouvelles.length} recommandation${nouvelles.length > 1 ? "s" : ""} générée${nouvelles.length > 1 ? "s" : ""}.`
          : actualisees.length > 0
            ? "Vos recommandations sont à jour."
            : "Génération terminée.",
      );
    } catch (cause: unknown) {
      setErreur(
        cause instanceof Error
          ? cause.message
          : "La génération des recommandations a échoué.",
      );
    } finally {
      setGenerationEnCours(false);
    }
  }

  return (
    <section
      aria-labelledby="recommandations-title"
      aria-busy={chargement || generationEnCours}
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="recommandations-title"
            className="text-lg font-semibold text-slate-900"
          >
            Mes recommandations
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Des conseils calculés à partir de vos résultats.
          </p>
        </div>
        <button
          type="button"
          onClick={lancerGeneration}
          disabled={chargement || generationEnCours}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {generationEnCours ? "Génération…" : "Générer mes recommandations"}
        </button>
      </div>

      {chargement ? (
        <p role="status" className="mt-5 text-sm text-slate-600">
          Chargement de vos recommandations…
        </p>
      ) : null}

      {erreur ? (
        <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{erreur}</p>
          {recommandations === null ? (
            <button
              type="button"
              onClick={chargerRecommandations}
              className="mt-3 min-h-11 font-medium text-red-900 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
            >
              Réessayer
            </button>
          ) : null}
        </div>
      ) : null}

      {message ? (
        <p role="status" className="mt-4 text-sm text-slate-700">
          {message}
        </p>
      ) : null}

      {recommandations?.length === 0 && !chargement ? (
        <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
          Aucune recommandation pour le moment. La génération propose des
          conseils lorsqu’une moyenne pondérée est inférieure à 10/20.
        </p>
      ) : null}

      {recommandations && recommandations.length > 0 ? (
        <ul className="mt-5 flex flex-col gap-3">
          {recommandations.map((recommandation) => (
            <li key={recommandation.id}>
              <article className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-4">
                <header className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">
                    {recommandation.titre ?? "Conseil personnalisé"}
                  </h3>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-indigo-900">
                    {libellesPriorite[recommandation.priorite]}
                  </span>
                </header>
                <p className="mt-2 text-sm leading-6 text-slate-700">
                  {recommandation.contenu}
                </p>
              </article>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
