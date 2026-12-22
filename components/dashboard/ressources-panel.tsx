"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ExternalLink,
  Search,
  Target,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

import {
  enregistrerFeedbackRessource,
  fetchRessources,
  fetchSuggestionsRessources,
  type Ressource,
  type SuggestionRessources,
} from "@/lib/api/ressources";
import { LIBELLES_MATIERES, NIVEAUX_SCOLAIRES } from "@/lib/ressources/referentiel";

const libelleNiveau = (code: string) =>
  NIVEAUX_SCOLAIRES.find((niveau) => niveau.code === code)?.libelle ?? code;

/** « 6e–3e », « 2nde–Terminale », « 6e–Terminale » ou liste courte. */
function resumeNiveaux(niveaux: string[]): string | null {
  if (niveaux.length === 0) return null;
  const ordre = NIVEAUX_SCOLAIRES.map((niveau) => niveau.code as string);
  const indices = niveaux
    .map((niveau) => ordre.indexOf(niveau))
    .filter((indice) => indice >= 0)
    .sort((a, b) => a - b);
  if (indices.length === 0) return null;
  const contigus = indices.every((indice, i) => i === 0 || indice === indices[i - 1] + 1);
  if (indices.length > 2 && contigus) {
    return `${libelleNiveau(ordre[indices[0]])}–${libelleNiveau(ordre[indices[indices.length - 1]])}`;
  }
  return indices.map((indice) => libelleNiveau(ordre[indice])).join(", ");
}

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
  const [matiereSaisie, setMatiereSaisie] = useState("");
  const [niveauSaisi, setNiveauSaisi] = useState("");
  const [matiere, setMatiere] = useState("");
  const [niveau, setNiveau] = useState("");
  const [suggestions, setSuggestions] = useState<SuggestionRessources[]>([]);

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

  // Les suggestions sont un complément : un échec ne bloque pas le catalogue.
  useEffect(() => {
    let actif = true;
    fetchSuggestionsRessources()
      .then((resultat) => {
        if (actif) setSuggestions(resultat);
      })
      .catch(() => {
        if (actif) setSuggestions([]);
      });
    return () => {
      actif = false;
    };
  }, []);

  const matieresDisponibles = useMemo(
    () =>
      Array.from(new Set(ressources.flatMap((ressource) => ressource.matieres)))
        .sort((a, b) =>
          (LIBELLES_MATIERES[a] ?? a).localeCompare(LIBELLES_MATIERES[b] ?? b, "fr"),
        ),
    [ressources],
  );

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
      const correspondALaMatiere =
        !matiere ||
        ressource.matieres.length === 0 ||
        ressource.matieres.includes(matiere);
      const correspondAuNiveau =
        !niveau ||
        ressource.niveaux.length === 0 ||
        ressource.niveaux.includes(niveau);
      return (
        correspondAuTag &&
        correspondALaMatiere &&
        correspondAuNiveau &&
        (!terme || texte.includes(terme))
      );
    });
  }, [matiere, niveau, recherche, ressources, tag]);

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
      {erreur ? (
        <div
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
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
      ) : null}

      {message ? (
        <p
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-900"
          role="status"
        >
          {message}
        </p>
      ) : null}

      {suggestions.length > 0 ? (
        <section
          aria-labelledby="titre-suggestions-ressources"
          className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5"
        >
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-200">
              <Target className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                className="text-base font-semibold text-slate-900"
                id="titre-suggestions-ressources"
              >
                Pour progresser
              </h2>
              <p className="text-xs text-slate-600">
                Des ressources pour les matières où votre moyenne est sous 10/20
              </p>
            </div>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {suggestions.map((suggestion) => (
              <li
                className="rounded-xl border border-amber-200/80 bg-white p-4"
                key={suggestion.matiere_id}
              >
                <p className="text-sm font-semibold text-slate-900">
                  {suggestion.matiere_nom}{" "}
                  <span className="font-normal text-slate-500">
                    — moyenne {suggestion.moyenne.toFixed(1).replace(".", ",")}/20
                  </span>
                </p>
                <ul className="mt-2 space-y-1.5">
                  {suggestion.ressources.map((ressource) => (
                    <li key={ressource.id}>
                      <a
                        className="inline-flex items-center gap-1 text-sm font-medium text-indigo-700 underline-offset-2 hover:underline"
                        href={ressource.url}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {ressource.titre}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div
        role="search"
        aria-labelledby="titre-recherche-ressources"
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
      >
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              className="text-base font-semibold text-slate-900"
              id="titre-recherche-ressources"
            >
              Trouver une ressource
            </h2>
            <p className="text-xs text-slate-500">
              Filtrez par mot-clé, matière, niveau ou thème
            </p>
          </div>
        </div>

        <form
          action="/dashboard/ressources"
          aria-labelledby="titre-recherche-ressources"
          className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_11rem_11rem_auto]"
          method="get"
          onSubmit={(event) => {
            event.preventDefault();
            setRecherche(rechercheSaisie);
            setTag(tagSaisi);
            setMatiere(matiereSaisie);
            setNiveau(niveauSaisi);
          }}
        >
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>Mot-clé</span>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                className="min-h-10 w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                name="q"
                onChange={(event) => setRechercheSaisie(event.target.value)}
                placeholder="Algèbre, méthodologie…"
                type="search"
                value={rechercheSaisie}
              />
            </div>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>Matière</span>
            <select
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              name="matiere"
              onChange={(event) => setMatiereSaisie(event.target.value)}
              value={matiereSaisie}
            >
              <option value="">Toutes les matières</option>
              {matieresDisponibles.map((code) => (
                <option key={code} value={code}>
                  {LIBELLES_MATIERES[code] ?? code}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>Niveau</span>
            <select
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              name="niveau"
              onChange={(event) => setNiveauSaisi(event.target.value)}
              value={niveauSaisi}
            >
              <option value="">Tous les niveaux</option>
              {NIVEAUX_SCOLAIRES.map((valeur) => (
                <option key={valeur.code} value={valeur.code}>
                  {valeur.libelle}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>Thème</span>
            <select
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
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
              className="min-h-10 w-full rounded-xl bg-slate-950 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              type="submit"
            >
              Rechercher
            </button>
          </div>
        </form>

        {tags.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => {
                setTagSaisi("");
                setTag("");
              }}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                tag === ""
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Tout afficher
            </button>
            {tags.map((valeur) => (
              <button
                key={valeur}
                type="button"
                onClick={() => {
                  setTagSaisi(valeur);
                  setTag(valeur);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  normaliser(tag) === normaliser(valeur)
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {valeur}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {chargement ? (
        <div className="space-y-3">
          <p role="status" className="text-sm font-medium text-slate-500">
            Chargement des ressources…
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        </div>
      ) : erreur ? null : ressources.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Le catalogue de ressources est vide pour le moment.
        </p>
      ) : ressourcesFiltrees.length === 0 ? (
        <p
          className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600"
          role="status"
        >
          Aucune ressource ne correspond à ces critères.
        </p>
      ) : (
        <section aria-label="Ressources disponibles">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500" role="status">
            {ressourcesFiltrees.length} ressource
            {ressourcesFiltrees.length > 1 ? "s" : ""}
          </p>
          <ul className="grid gap-4 lg:grid-cols-2">
            {ressourcesFiltrees.map((ressource) => (
              <li
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card transition hover:border-indigo-200 hover:shadow-soft"
                key={ressource.id}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    {ressource.categorie ? (
                      <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-indigo-700 ring-1 ring-indigo-200/80">
                        {ressource.categorie}
                      </span>
                    ) : (
                      <span />
                    )}
                    <a
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                      href={ressource.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span>Ouvrir la ressource</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  <h3 className="mt-3 text-base font-bold text-slate-900">
                    {ressource.titre}
                  </h3>
                  {ressource.description ? (
                    <p className="mt-1.5 text-sm leading-6 text-slate-600">
                      {ressource.description}
                    </p>
                  ) : null}
                  {ressource.matieres.length > 0 || ressource.niveaux.length > 0 ? (
                    <p className="mt-2 text-xs font-medium text-slate-500">
                      {ressource.matieres
                        .map((code) => LIBELLES_MATIERES[code] ?? code)
                        .join(" · ")}
                      {ressource.matieres.length > 0 && resumeNiveaux(ressource.niveaux)
                        ? " — "
                        : ""}
                      {resumeNiveaux(ressource.niveaux) ?? ""}
                    </p>
                  ) : null}
                  <ul
                    aria-label="Thèmes"
                    className="mt-3 flex flex-wrap gap-1.5"
                  >
                    {ressource.tags.map((valeur) => (
                      <li
                        className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                        key={valeur}
                      >
                        {valeur}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <p className="text-xs font-medium text-slate-500">
                    Cette ressource vous a-t-elle été utile ?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      aria-pressed={ressource.feedback_utile === true}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 aria-pressed:border-emerald-600 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800 disabled:opacity-60"
                      disabled={envoiId === ressource.id}
                      onClick={() => void envoyerFeedback(ressource, true)}
                      type="button"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Utile</span>
                    </button>
                    <button
                      aria-pressed={ressource.feedback_utile === false}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 aria-pressed:border-amber-600 aria-pressed:bg-amber-50 aria-pressed:text-amber-800 disabled:opacity-60"
                      disabled={envoiId === ressource.id}
                      onClick={() => void envoyerFeedback(ressource, false)}
                      type="button"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pas utile</span>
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
