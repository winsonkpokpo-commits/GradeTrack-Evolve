"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  enregistrerFeedbackRessource,
  fetchRessources,
  type Ressource,
} from "@/lib/api/ressources";

function normaliser(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr");
}

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : "Une erreur inattendue est survenue.";
}

export function RessourcesPanel() {
  const [ressources, setRessources] = useState<Ressource[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [envoiId, setEnvoiId] = useState<string | null>(null);
  const [rechercheSaisie, setRechercheSaisie] = useState("");
  const [tagSaisi, setTagSaisi] = useState("");
  const [recherche, setRecherche] = useState("");
  const [tag, setTag] = useState("");

  const chargerRessources = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      setRessources(await fetchRessources());
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void chargerRessources();
  }, [chargerRessources]);

  const tags = useMemo(
    () =>
      Array.from(new Set(ressources.flatMap((ressource) => ressource.tags)))
        .sort((a, b) => a.localeCompare(b, "fr")),
    [ressources],
  );

  const ressourcesFiltrees = useMemo(() => {
    const terme = normaliser(recherche.trim());
    return ressources.filter((ressource) => {
      const correspondAuTag =
        !tag ||
        ressource.tags.some(
          (tagRessource) => normaliser(tagRessource) === normaliser(tag),
        );
      const texte = normaliser(
        [
          ressource.titre,
          ressource.categorie ?? "",
          ressource.description ?? "",
          ...ressource.tags,
        ].join(" "),
      );
      return correspondAuTag && (!terme || texte.includes(terme));
    });
  }, [recherche, ressources, tag]);

  async function envoyerFeedback(ressource: Ressource, utile: boolean) {
    setErreur(null);
    setMessage(null);
    setEnvoiId(ressource.id);
    try {
      await enregistrerFeedbackRessource(ressource.id, utile);
      setRessources((actuelles) =>
        actuelles.map((ligne) =>
          ligne.id === ressource.id
            ? { ...ligne, feedback_utile: utile }
            : ligne,
        ),
      );
      setMessage("Merci pour votre avis.");
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoiId(null);
    }
  }

  return (
    <div className="space-y-6">
      {erreur && (
        <div
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
          role="alert"
        >
          <p>{erreur}</p>
          <button
            className="mt-2 font-semibold underline"
            disabled={chargement}
            onClick={() => void chargerRessources()}
            type="button"
          >
            Réessayer
          </button>
        </div>
      )}
      {message && (
        <p
          className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
          role="status"
        >
          {message}
        </p>
      )}

      <search aria-labelledby="titre-recherche-ressources">
        <h2
          className="mb-3 text-lg font-semibold text-slate-900"
          id="titre-recherche-ressources"
        >
          Trouver une ressource
        </h2>
        <form
          action="/dashboard/ressources"
          aria-labelledby="titre-recherche-ressources"
          className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_16rem_auto]"
          method="get"
          onSubmit={(event) => {
            event.preventDefault();
            setRecherche(rechercheSaisie);
            setTag(tagSaisi);
          }}
        >
          <label className="grid gap-1 text-sm font-medium text-slate-700">
            Mot-clé
            <input
              className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              name="q"
              onChange={(event) => setRechercheSaisie(event.target.value)}
              type="search"
              value={rechercheSaisie}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-slate-700">
            Thème
            <select
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              name="tag"
              onChange={(event) => setTagSaisi(event.target.value)}
              value={tagSaisi}
            >
              <option value="">Tous les thèmes</option>
              {tags.map((valeur) => (
                <option key={valeur} value={valeur}>
                  {valeur}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              className="min-h-11 w-full rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              type="submit"
            >
              Rechercher
            </button>
          </div>
        </form>
      </search>

      {chargement ? (
        <p role="status">Chargement des ressources…</p>
      ) : erreur ? null : ressources.length === 0 ? (
        <p className="text-sm text-slate-600">
          Le catalogue de ressources est vide pour le moment.
        </p>
      ) : ressourcesFiltrees.length === 0 ? (
        <p className="text-sm text-slate-600" role="status">
          Aucune ressource ne correspond à ces critères.
        </p>
      ) : (
        <section aria-label="Ressources disponibles">
          <p className="mb-3 text-sm text-slate-600" role="status">
            {ressourcesFiltrees.length} ressource
            {ressourcesFiltrees.length > 1 ? "s" : ""}
          </p>
          <ul className="grid gap-4 lg:grid-cols-2">
            {ressourcesFiltrees.map((ressource) => (
              <li
                className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                key={ressource.id}
              >
                <div>
                  {ressource.categorie && (
                    <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                      {ressource.categorie}
                    </p>
                  )}
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">
                    {ressource.titre}
                  </h3>
                  {ressource.description && (
                    <p className="mt-2 text-sm leading-6 text-slate-700">
                      {ressource.description}
                    </p>
                  )}
                  <ul aria-label="Thèmes" className="mt-3 flex flex-wrap gap-2">
                    {ressource.tags.map((valeur) => (
                      <li
                        className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700"
                        key={valeur}
                      >
                        {valeur}
                      </li>
                    ))}
                  </ul>
                </div>
                <a
                  className="font-semibold text-indigo-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
                  href={ressource.url}
                >
                  Ouvrir la ressource
                </a>
                <div className="border-t border-slate-200 pt-3">
                  <p className="mb-2 text-sm font-medium text-slate-700">
                    Cette ressource vous a-t-elle été utile ?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      aria-pressed={ressource.feedback_utile === true}
                      className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 aria-pressed:border-indigo-700 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-950 disabled:opacity-60"
                      disabled={envoiId === ressource.id}
                      onClick={() => void envoyerFeedback(ressource, true)}
                      type="button"
                    >
                      Utile
                    </button>
                    <button
                      aria-pressed={ressource.feedback_utile === false}
                      className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 aria-pressed:border-indigo-700 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-950 disabled:opacity-60"
                      disabled={envoiId === ressource.id}
                      onClick={() => void envoyerFeedback(ressource, false)}
                      type="button"
                    >
                      Pas utile
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
