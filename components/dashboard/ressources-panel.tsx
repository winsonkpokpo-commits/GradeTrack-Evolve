"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookmarkPlus,
  ExternalLink,
  Search,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

import { AjouterAuCarnet } from "@/components/carnet/ajouter-au-carnet";
import { ApercuLien, Miniature } from "@/components/ui/apercu-lien";
import { boutonAction, boutonClair, boutonErreur } from "@/components/ui/boutons";
import {
  enregistrerFeedbackRessource,
  fetchRessources,
  fetchSuggestionsRessources,
  type Ressource,
  type SuggestionRessources,
} from "@/lib/api/ressources";
import { siteDe } from "@/lib/ressources/miniatures";
import { LIBELLES_MATIERES, NIVEAUX_SCOLAIRES } from "@/lib/ressources/referentiel";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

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

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : t("Une erreur inattendue est survenue.");
}

export function RessourcesPanel() {
  const t = useT();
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
  const [aRanger, setARanger] = useState<Ressource | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionRessources[]>([]);

  const chargerRessources = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      setRessources(await fetchRessources());
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setChargement(false);
    }
  }, [t]);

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
      setMessage(t("Merci pour votre avis."));
    } catch (cause) {
      setErreur(messageErreur(t, cause));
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
          <p>{t(erreur)}</p>
          <button
            className={`mt-3 ${boutonErreur}`}
            disabled={chargement}
            onClick={() => void chargerRessources()}
            type="button"
          >
            {t("Réessayer")}
          </button>
        </div>
      ) : null}

      {message ? (
        <p
          className="rounded-xl bg-sauge p-3.5 text-sm font-medium text-indigo-900"
          role="status"
        >
          {t(message)}</p>
      ) : null}

      {suggestions.length > 0 ? (
        <section
          aria-labelledby="titre-suggestions-ressources"
          className="rounded-3xl bg-sable p-5 sm:p-7"
        >
          <div className="mb-3 flex items-center gap-2.5">
            <div>
              <h2
                className="text-2xl font-bold"
                id="titre-suggestions-ressources"
              >
                {t("Pour progresser")}
              </h2>
              <p className="text-sm text-slate-700">
                {t("Vos matières, en commençant par celle à travailler d’abord.")}
              </p>
            </div>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {suggestions.map((suggestion) => (
              <li
                className="rounded-2xl bg-white p-4"
                key={suggestion.matiere_id}
              >
                <p className="text-sm font-semibold text-slate-900">
                  {t(suggestion.matiere_nom)}{" "}<span className="font-normal text-slate-700">
                    {t("moyenne {0}/20", suggestion.moyenne.toLocaleString(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))}
                  </span>
                </p>
                <ul className="mt-2 space-y-1.5">
                  {suggestion.ressources.map((ressource) => (
                    <li className="flex items-stretch gap-1.5" key={ressource.id}>
                      <div className="min-w-0 flex-1">
                        <ApercuLien matiere={suggestion.matiere_nom} titre={ressource.titre} url={ressource.url} />
                      </div>
                      <button
                        aria-label={t("Ajouter {0} à un carnet", ressource.titre)}
                        className="grid w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-800 transition-colors hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                        onClick={() => setARanger(ressource)}
                        title={t("Ajouter à un carnet")}
                        type="button"
                      >
                        <BookmarkPlus aria-hidden="true" className="h-5 w-5" />
                      </button>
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
        className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7"
      >
        <div className="mb-4 flex items-center gap-2.5">
          <div>
            <h2
              className="text-2xl font-bold"
              id="titre-recherche-ressources"
            >
              {t("Trouver une ressource")}
            </h2>
            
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
          <label className="grid gap-1.5 text-sm font-semibold">
            <span>{t("Mot-clé")}</span>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600"
                aria-hidden="true"
              />
              <input
                className="min-h-11 w-full rounded-xl border border-slate-400 bg-white py-2 pl-9 pr-3 text-base font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                name="q"
                onChange={(event) => setRechercheSaisie(event.target.value)}
                placeholder={t("Algèbre, méthodologie…")}
                type="search"
                value={rechercheSaisie}
              />
            </div>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            <span>{t("Matière")}</span>
            <select
              className="min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              name="matiere"
              onChange={(event) => setMatiereSaisie(event.target.value)}
              value={matiereSaisie}
            >
              <option value="">{t("Toutes les matières")}</option>
              {matieresDisponibles.map((code) => (
                <option key={code} value={code}>
                  {t(LIBELLES_MATIERES[code] ?? code)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            <span>{t("Niveau")}</span>
            <select
              className="min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              name="niveau"
              onChange={(event) => setNiveauSaisi(event.target.value)}
              value={niveauSaisi}
            >
              <option value="">{t("Tous les niveaux")}</option>
              {NIVEAUX_SCOLAIRES.map((valeur) => (
                <option key={valeur.code} value={valeur.code}>
                  {t(valeur.libelle)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            <span>{t("Thème")}</span>
            <select
              className="min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              name="tag"
              onChange={(event) => setTagSaisi(event.target.value)}
              value={tagSaisi}
            >
              <option value="">{t("Tous les thèmes")}</option>
              {tags.map((valeur) => (
                <option key={valeur} value={valeur}>
                  {valeur}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              className={`${boutonClair} w-full`}
              type="submit"
            >
              {t("Rechercher")}
            </button>
          </div>
        </form>

        {tags.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-white/20 pt-4">
            <button
              type="button"
              onClick={() => {
                setTagSaisi("");
                setTag("");
              }}
              className={`min-h-9 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
                tag === ""
                  ? "bg-white text-indigo-900"
                  : "bg-indigo-700 text-white hover:bg-indigo-600"
              }`}
            >
              {t("Tout afficher")}
            </button>
            {tags.map((valeur) => (
              <button
                key={valeur}
                type="button"
                onClick={() => {
                  setTagSaisi(valeur);
                  setTag(valeur);
                }}
                className={`min-h-9 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
                  normaliser(tag) === normaliser(valeur)
                    ? "bg-white text-indigo-900"
                    : "bg-indigo-700 text-white hover:bg-indigo-600"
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
          <p role="status" className="text-sm font-medium text-slate-700">
            {t("Chargement des ressources…")}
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
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-700">
          {t("Le catalogue de ressources est vide pour le moment.")}
        </p>
      ) : ressourcesFiltrees.length === 0 ? (
        <p
          className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-700"
          role="status"
        >
          {t("Aucune ressource ne correspond à ces critères.")}
        </p>
      ) : (
        <section aria-label={t("Ressources disponibles")}>
          <p className="mb-3 text-xs font-semibold text-slate-700" role="status">
            {t("{0} ressource{1}", ressourcesFiltrees.length, ressourcesFiltrees.length > 1 ? "s" : "")}
          </p>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ressourcesFiltrees.map((ressource) => (
              <li
                className="group relative flex flex-col overflow-hidden rounded-3xl bg-indigo-50 transition-colors hover:bg-indigo-100"
                key={ressource.id}
              >
                <Miniature
                  className="w-full"
                  matiere={LIBELLES_MATIERES[ressource.matieres[0]] ?? ressource.categorie ?? ""}
                  url={ressource.url}
                />
                <div className="flex-1 p-4">
                  <p className="flex items-center gap-1.5 text-sm text-slate-700">
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{siteDe(ressource.url)}</span>
                  </p>
                  <h3 className="mt-1 text-lg font-bold">
                    {/* Le lien couvre l'image et le texte : toute la carte s'ouvre. */}
                    <a
                      className="after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600 group-hover:text-indigo-700"
                      href={ressource.url}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {ressource.titre}
                      <span className="sr-only">{" "}{t("(nouvel onglet)")}</span>
                    </a>
                  </h3>
                  {ressource.description ? (
                    <p className="mt-1.5 text-sm leading-6 text-slate-700">
                      {ressource.description}
                    </p>
                  ) : null}
                  {ressource.matieres.length > 0 || ressource.niveaux.length > 0 ? (
                    <p className="mt-2 text-xs font-medium text-slate-700">
                      {ressource.matieres
                        .map((code) => t(LIBELLES_MATIERES[code] ?? code))
                        .join(", ")}
                      {ressource.matieres.length > 0 && resumeNiveaux(ressource.niveaux)
                        ? ", "
                        : ""}
                      {resumeNiveaux(ressource.niveaux) ?? ""}
                    </p>
                  ) : null}
                  <ul
                    aria-label={t("Thèmes")}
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

                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 p-4 pt-0">
                  <button
                    aria-label={t("Ajouter {0} à un carnet", ressource.titre)}
                    className={`${boutonAction} w-full !bg-white`}
                    onClick={() => setARanger(ressource)}
                    type="button"
                  >
                    <BookmarkPlus aria-hidden="true" className="h-4 w-4" />
                    {t("Ajouter à un carnet")}
                  </button>
                  <p className="text-xs font-medium text-slate-700">
                    {t("Cela vous a aidé ?")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      aria-pressed={ressource.feedback_utile === true}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 aria-pressed:border-emerald-600 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800 disabled:opacity-60"
                      disabled={envoiId === ressource.id}
                      onClick={() => void envoyerFeedback(ressource, true)}
                      type="button"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t("Utile")}</span>
                    </button>
                    <button
                      aria-pressed={ressource.feedback_utile === false}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 aria-pressed:border-amber-600 aria-pressed:bg-amber-50 aria-pressed:text-amber-800 disabled:opacity-60"
                      disabled={envoiId === ressource.id}
                      onClick={() => void envoyerFeedback(ressource, false)}
                      type="button"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t("Pas utile")}</span>
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {aRanger ? <AjouterAuCarnet onFermer={() => setARanger(null)} ressource={aRanger} /> : null}
    </div>
  );
}
