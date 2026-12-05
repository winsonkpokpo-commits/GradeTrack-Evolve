"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Lightbulb,
  RefreshCw,
  Sparkles,
} from "lucide-react";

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

const stylesPriorite: Record<Recommandation["priorite"], string> = {
  haute: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  normale: "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200",
  basse: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
};

function iconeType(type: Recommandation["type"]) {
  switch (type) {
    case "alerte":
      return AlertTriangle;
    case "rappel":
      return Bell;
    case "ressource":
      return BookOpen;
    default:
      return Lightbulb;
  }
}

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
      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="recommandations-title"
              className="text-base font-semibold text-slate-900"
            >
              Mes recommandations
            </h2>
            <p className="text-xs text-slate-500">
              Des conseils calculés à partir de vos résultats.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={lancerGeneration}
          disabled={chargement || generationEnCours}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${generationEnCours ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>
            {generationEnCours ? "Génération…" : "Générer mes recommandations"}
          </span>
        </button>
      </div>

      {chargement ? (
        <div className="mt-5 space-y-2.5">
          <p role="status" className="text-sm text-slate-500">
            Chargement de vos recommandations…
          </p>
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : null}

      {erreur ? (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <p className="text-sm text-red-800">{erreur}</p>
          {recommandations === null ? (
            <button
              type="button"
              onClick={chargerRecommandations}
              className="mt-3 min-h-10 font-semibold text-red-900 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
            >
              Réessayer
            </button>
          ) : null}
        </div>
      ) : null}

      {message ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800"
        >
          {message}
        </p>
      ) : null}

      {recommandations?.length === 0 && !chargement ? (
        <p className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50 p-4 text-sm text-slate-600">
          Aucune recommandation pour le moment. La génération propose des
          conseils lorsqu’une moyenne pondérée est inférieure à 10/20.
        </p>
      ) : null}

      {recommandations && recommandations.length > 0 ? (
        <ul className="mt-5 flex flex-col gap-3">
          {recommandations.map((recommandation) => {
            const Icon = iconeType(recommandation.type);
            return (
              <li key={recommandation.id}>
                <article className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 transition hover:border-indigo-200 hover:bg-indigo-50/30">
                  <header className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon
                        className="h-4 w-4 shrink-0 text-indigo-600"
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-semibold text-slate-900">
                        {recommandation.titre ?? "Conseil personnalisé"}
                      </h3>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        stylesPriorite[recommandation.priorite]
                      }`}
                    >
                      {libellesPriorite[recommandation.priorite]}
                    </span>
                  </header>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {recommandation.contenu}
                  </p>
                </article>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
