"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Building2, Search, ShieldCheck, UserPlus } from "lucide-react";

import {
  creerEtablissementAdmin,
  demanderAccesAdmin,
  fetchMesDemandesAdmin,
  rechercherEtablissementsAdmin,
  type DemandeAdmin,
  type EtablissementDisponible,
} from "@/lib/api/admin-onboarding";
import { ChampsNiveauSerie } from "@/components/school/champs-niveau-serie";
import {
  DEPARTEMENTS,
  TYPES_ETABLISSEMENT,
  calendrierParDefaut,
  type Calendrier,
} from "@/lib/ecole/benin";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : t("Une erreur inattendue est survenue. Réessayez.");
}

const STATUTS: Record<string, string> = { en_attente: "en attente", acceptee: "acceptée", refusee: "refusée" };

const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

export function AdminOnboardingPanel() {
  const t = useT();
  const router = useRouter();
  const [parcours, setParcours] = useState<"creer" | "rejoindre">("creer");
  const [recherche, setRecherche] = useState("");
  const [etablissements, setEtablissements] = useState<EtablissementDisponible[]>([]);
  const [etablissementId, setEtablissementId] = useState("");
  const [demandes, setDemandes] = useState<DemandeAdmin[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [typeEtablissement, setTypeEtablissement] = useState("college_prive");
  const [calendrier, setCalendrier] = useState<Calendrier>("trimestre");

  const chargerDemandes = useCallback(async () => {
    try {
      setDemandes(await fetchMesDemandesAdmin());
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    }
  }, [t]);

  useEffect(() => {
    void chargerDemandes();
  }, [chargerDemandes]);

  async function chercher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    setEtablissements([]);
    setEtablissementId("");
    try {
      setEtablissements(await rechercherEtablissementsAdmin(recherche.trim()));
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    }
  }

  async function creerEtablissement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    setEnvoi(true);
    const form = new FormData(event.currentTarget);
    try {
      await creerEtablissementAdmin({
        nom: String(form.get("nom_etablissement") ?? "").trim(),
        ville: String(form.get("ville") ?? "").trim(),
        type_etablissement: typeEtablissement,
        calendrier,
        departement: String(form.get("departement") ?? "") || null,
        commune: String(form.get("commune") ?? "").trim() || null,
        nom_classe: String(form.get("nom_classe") ?? "").trim(),
        niveau_classe: String(form.get("niveau_classe") ?? "").trim(),
        serie_classe: String(form.get("serie_classe") ?? "") || null,
        annee_scolaire: String(form.get("annee_scolaire") ?? "").trim() || null,
      });
      router.push("/administration");
      router.refresh();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function demanderAcces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!etablissementId) {
      setErreur(t("Sélectionnez un établissement dans les résultats."));
      return;
    }
    setErreur(null);
    setEnvoi(true);
    try {
      await demanderAccesAdmin(etablissementId);
      setMessage(
        t("Demande envoyée. L’administration de l’établissement doit l’approuver."),
      );
      await chargerDemandes();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="space-y-6">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-semibold text-slate-900">
          {t("Comment souhaitez-vous rejoindre GradeTrack ?")}
        </legend>
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
            parcours === "creer"
              ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600/20"
              : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
          }`}
        >
          <input
            type="radio"
            name="parcours_admin"
            value="creer"
            checked={parcours === "creer"}
            onChange={() => setParcours("creer")}
            className="mt-1 accent-indigo-600"
          />
          <span>
            <span className="flex items-center gap-1.5 font-semibold text-slate-900">
              <Building2 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              {t("Créer une école")}
            </span>
            <span className="mt-1 block text-sm leading-5 text-slate-700">
              {t("Vous devenez son administrateur et créez sa première classe.")}
            </span>
          </span>
        </label>

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
            parcours === "rejoindre"
              ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600/20"
              : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
          }`}
        >
          <input
            type="radio"
            name="parcours_admin"
            value="rejoindre"
            checked={parcours === "rejoindre"}
            onChange={() => setParcours("rejoindre")}
            className="mt-1 accent-indigo-600"
          />
          <span>
            <span className="flex items-center gap-1.5 font-semibold text-slate-900">
              <UserPlus className="h-4 w-4 text-cyan-600" aria-hidden="true" />
              {t("Demander l’accès à une école existante")}
            </span>
            <span className="mt-1 block text-sm leading-5 text-slate-700">
              {t("Un administrateur actuel devra approuver votre demande.")}
            </span>
          </span>
        </label>
      </fieldset>

      {parcours === "creer" ? (
        <form
          aria-labelledby="create-establishment-title"
          className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-5"
          onSubmit={creerEtablissement}
        >
          <h2 id="create-establishment-title" className="sr-only">
            {t("Créer un établissement et sa première classe")}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="nom-etablissement"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {t("Nom de l’établissement")}
              </label>
              <input
                id="nom-etablissement"
                name="nom_etablissement"
                required
                minLength={2}
                maxLength={160}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="ville-etablissement"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {t("Ville")}
              </label>
              <input
                id="ville-etablissement"
                name="ville"
                autoComplete="address-level2"
                required
                minLength={2}
                maxLength={120}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="type-etablissement"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {t("Type d’établissement")}
              </label>
              <select
                id="type-etablissement"
                name="type_etablissement"
                value={typeEtablissement}
                onChange={(event) => {
                  setTypeEtablissement(event.target.value);
                  setCalendrier(calendrierParDefaut(event.target.value));
                }}
                className={inputClass}
              >
                {TYPES_ETABLISSEMENT.map((type) => (
                  <option key={type.valeur} value={type.valeur}>
                    {t(type.libelle)}</option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="departement-etablissement"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {t("Département")}
              </label>
              <select
                id="departement-etablissement"
                name="departement"
                defaultValue=""
                className={inputClass}
              >
                <option value="">{t("Non précisé")}</option>
                {DEPARTEMENTS.map((departement) => (
                  <option key={departement} value={departement}>
                    {departement}</option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="commune-etablissement"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {t("Commune (facultatif)")}
              </label>
              <input
                id="commune-etablissement"
                name="commune"
                maxLength={80}
                className={inputClass}
              />
            </div>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1.5 text-sm font-medium text-slate-700">
                {t("Découpage de l’année")}
              </legend>
              <div className="flex flex-wrap gap-2">
                {(["trimestre", "semestre"] as const).map((valeur) => (
                  <label
                    key={valeur}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-900"
                  >
                    <input
                      type="radio"
                      name="calendrier"
                      value={valeur}
                      checked={calendrier === valeur}
                      onChange={() => setCalendrier(valeur)}
                      className="accent-indigo-600"
                    />
                    {valeur === "trimestre" ? t("Trimestres (privé)") : t("Semestres (public)")}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label
                htmlFor="nom-classe"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {t("Première classe")}
              </label>
              <input
                id="nom-classe"
                name="nom_classe"
                required
                maxLength={80}
                placeholder="2nde C1"
                className={inputClass}
              />
            </div>
            <ChampsNiveauSerie
              idPrefixe="premiere-classe"
              nomNiveau="niveau_classe"
              nomSerie="serie_classe"
              classeChamp={inputClass}
            />
            <div>
              <label
                htmlFor="annee-scolaire"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {t("Année scolaire (facultatif)")}
              </label>
              <input
                id="annee-scolaire"
                name="annee_scolaire"
                maxLength={20}
                placeholder="2026-2027"
                className={inputClass}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={envoi}
            className="min-h-11 rounded-xl bg-indigo-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {envoi ? t("Création…") : t("Créer l’établissement")}
          </button>
        </form>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-5">
          <div role="search">
            <form
              aria-labelledby="search-establishment-title"
              onSubmit={chercher}
              className="flex flex-wrap gap-3"
            >
              <h2 id="search-establishment-title" className="sr-only">
                {t("Rechercher un établissement")}
              </h2>
              <label htmlFor="recherche-etablissement" className="sr-only">
                {t("Rechercher par nom ou ville")}
              </label>
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600"
                  aria-hidden="true"
                />
                <input
                  id="recherche-etablissement"
                  type="search"
                  value={recherche}
                  onChange={(event) => setRecherche(event.target.value)}
                  required
                  minLength={2}
                  placeholder={t("Nom de l’école ou ville")}
                  className={`${inputClass} pl-9`}
                />
              </div>
              <button
                type="submit"
                className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {t("Rechercher")}
              </button>
            </form>
          </div>
          {etablissements.length ? (
            <form
              aria-labelledby="request-establishment-title"
              onSubmit={demanderAcces}
              className="space-y-3"
            >
              <h2 id="request-establishment-title" className="sr-only">
                {t("Demander l’accès à l’établissement sélectionné")}
              </h2>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-slate-800">
                  {t("Résultats")}
                </legend>
                {etablissements.map((etablissement) => (
                  <label
                    key={etablissement.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-white p-3.5 transition ${
                      etablissementId === etablissement.id
                        ? "border-indigo-600 ring-1 ring-indigo-600/20"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="etablissement_id"
                      value={etablissement.id}
                      checked={etablissementId === etablissement.id}
                      onChange={() => setEtablissementId(etablissement.id)}
                      required
                      className="accent-indigo-600"
                    />
                    <span className="text-sm font-medium text-slate-900">
                      {etablissement.nom} — {etablissement.ville}
                    </span>
                  </label>
                ))}
              </fieldset>
              <button
                type="submit"
                disabled={envoi}
                className="min-h-11 rounded-xl bg-indigo-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {t("Envoyer la demande d’accès")}
              </button>
            </form>
          ) : null}
          {demandes.length ? (
            <section
              aria-labelledby="admin-request-status-title"
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <h2
                id="admin-request-status-title"
                className="text-sm font-semibold text-slate-900"
              >
                {t("Mes demandes")}
              </h2>
              <ul className="mt-2 space-y-2 text-sm text-slate-700">
                {demandes.map((demande) => (
                  <li
                    key={demande.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
                  >
                    <span>
                      {demande.etablissement_nom} — {demande.ville}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {t(STATUTS[demande.statut] ?? demande.statut)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}

      {erreur ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
        >
          {t(erreur)}</p>
      ) : null}
      {message ? (
        <p
          role="status"
          className="rounded-xl bg-sauge p-3.5 text-sm text-indigo-900"
        >
          {t(message)}</p>
      ) : null}

      <div className="flex items-start gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-4 text-sm leading-6 text-indigo-950">
        <ShieldCheck
          className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600"
          aria-hidden="true"
        />
        <p>
          {t("Le rôle admin ne donne pas accès aux résultats des élèves. Cet accès ne s’ouvre qu’après leur acceptation explicite d’une invitation scolaire.")}
        </p>
      </div>
    </div>
  );
}
