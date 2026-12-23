"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Building2, CalendarDays, MapPin, Pencil } from "lucide-react";

import { boutonNeutre } from "@/components/ui/boutons";
import { LogoEtablissement } from "@/components/school/logo-etablissement";
import {
  fetchEtablissementsAdmin,
  modifierProfilEtablissement,
  type EtablissementAdmin,
} from "@/lib/api/ecole";
import {
  DEPARTEMENTS,
  TYPES_ETABLISSEMENT,
  libelleCalendrier,
  libelleType,
  type Calendrier,
} from "@/lib/ecole/benin";
import { fonctionDe, libelleFonction } from "@/lib/ecole/direction";

const champ =
  "w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

/** Profil des établissements administrés, modifiable par leur admin. */
export function ProfilEtablissement() {
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[] | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      setEtablissements(await fetchEtablissementsAdmin());
      setErreurChargement(null);
    } catch (cause) {
      setErreurChargement(messageErreur(cause));
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  if (erreurChargement) {
    return (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
        {erreurChargement}
      </p>
    );
  }
  if (!etablissements || etablissements.length === 0) return null;

  return (
    <section aria-labelledby="profil-etablissement-titre" className="space-y-3">
      <h2 id="profil-etablissement-titre" className="text-lg font-semibold text-slate-900">
        {etablissements.length > 1 ? "Mes établissements" : "Mon établissement"}
      </h2>
      {etablissements.map((etablissement) => (
        <CarteEtablissement
          key={etablissement.id}
          etablissement={etablissement}
          onModifie={(nouveau) =>
            setEtablissements((liste) =>
              (liste ?? []).map((e) => (e.id === nouveau.id ? nouveau : e)),
            )
          }
        />
      ))}
    </section>
  );
}

function CarteEtablissement({
  etablissement,
  onModifie,
}: {
  etablissement: EtablissementAdmin;
  onModifie: (etablissement: EtablissementAdmin) => void;
}) {
  const [edition, setEdition] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const boutonModifier = useRef<HTMLButtonElement>(null);
  const premierChamp = useRef<HTMLInputElement>(null);
  const id = `etab-${etablissement.id}`;
  const calendrier: Calendrier = etablissement.calendrier ?? "trimestre";
  const typeConnu = TYPES_ETABLISSEMENT.some((t) => t.valeur === etablissement.type_etablissement);
  const lieu = [etablissement.commune, etablissement.ville, etablissement.departement]
    .filter((valeur, index, liste) => valeur && liste.indexOf(valeur) === index)
    .join(", ");

  useEffect(() => {
    if (edition) premierChamp.current?.focus();
  }, [edition]);

  async function enregistrer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setEnvoi(true);
    setErreur(null);
    try {
      const nouveau = await modifierProfilEtablissement(etablissement.id, {
        nom: String(form.get("nom") ?? "").trim(),
        ville: String(form.get("ville") ?? "").trim(),
        type_etablissement: String(form.get("type_etablissement") ?? ""),
        departement: String(form.get("departement") ?? ""),
        commune: String(form.get("commune") ?? "").trim(),
        calendrier: form.get("calendrier") === "semestre" ? "semestre" : "trimestre",
      });
      onModifie(nouveau);
      setEdition(false);
      setAnnonce("Profil de l’établissement enregistré.");
      requestAnimationFrame(() => boutonModifier.current?.focus());
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <article className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
      <p className="sr-only" role="status">
        {annonce}
      </p>
      {edition ? (
        <form aria-labelledby={`${id}-titre-form`} onSubmit={enregistrer} className="space-y-4">
          <h3 id={`${id}-titre-form`} className="font-semibold text-slate-900">
            Modifier le profil de {etablissement.nom}
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-nom`} className="mb-1.5 block text-sm font-medium text-slate-700">
                Nom de l’établissement
              </label>
              <input
                ref={premierChamp}
                id={`${id}-nom`}
                name="nom"
                required
                minLength={2}
                maxLength={160}
                defaultValue={etablissement.nom}
                className={champ}
              />
            </div>
            <div>
              <label htmlFor={`${id}-type`} className="mb-1.5 block text-sm font-medium text-slate-700">
                Type d’établissement
              </label>
              <select
                id={`${id}-type`}
                name="type_etablissement"
                defaultValue={etablissement.type_etablissement ?? "college_prive"}
                className={champ}
              >
                {!typeConnu && etablissement.type_etablissement ? (
                  <option value={etablissement.type_etablissement}>
                    {libelleType(etablissement.type_etablissement)}
                  </option>
                ) : null}
                {TYPES_ETABLISSEMENT.map((type) => (
                  <option key={type.valeur} value={type.valeur}>
                    {type.libelle}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-departement`} className="mb-1.5 block text-sm font-medium text-slate-700">
                Département
              </label>
              <select
                id={`${id}-departement`}
                name="departement"
                defaultValue={etablissement.departement ?? ""}
                className={champ}
              >
                <option value="">Non précisé</option>
                {DEPARTEMENTS.map((departement) => (
                  <option key={departement} value={departement}>
                    {departement}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-commune`} className="mb-1.5 block text-sm font-medium text-slate-700">
                Commune (facultatif)
              </label>
              <input
                id={`${id}-commune`}
                name="commune"
                maxLength={80}
                defaultValue={etablissement.commune ?? ""}
                className={champ}
              />
            </div>
            <div>
              <label htmlFor={`${id}-ville`} className="mb-1.5 block text-sm font-medium text-slate-700">
                Ville
              </label>
              <input
                id={`${id}-ville`}
                name="ville"
                required
                minLength={2}
                maxLength={120}
                autoComplete="address-level2"
                defaultValue={etablissement.ville}
                className={champ}
              />
            </div>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1.5 text-sm font-medium text-slate-700">Découpage de l’année</legend>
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
                      defaultChecked={calendrier === valeur}
                      className="accent-indigo-600"
                    />
                    {valeur === "trimestre" ? "Trimestres (privé)" : "Semestres (public)"}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          {erreur ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {erreur}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={envoi}
              className="min-h-11 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {envoi ? "Enregistrement…" : "Enregistrer le profil"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEdition(false);
                setErreur(null);
                requestAnimationFrame(() => boutonModifier.current?.focus());
              }}
              className={boutonNeutre}
            >
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
              <Building2 aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h3 className="font-semibold text-slate-900">{etablissement.nom}</h3>
              <p className="text-sm text-slate-600">{libelleType(etablissement.type_etablissement)}</p>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                <li className="flex items-center gap-1.5">
                  <MapPin aria-hidden="true" className="h-4 w-4 text-slate-500" />
                  {lieu || etablissement.ville}
                </li>
                <li className="flex items-center gap-1.5">
                  <CalendarDays aria-hidden="true" className="h-4 w-4 text-slate-500" />
                  {libelleCalendrier(calendrier)}
                </li>
                {etablissement.fonction ? (
                  <li>Votre fonction : {libelleFonction(etablissement.fonction)}</li>
                ) : null}
              </ul>
            </div>
          </div>
          {fonctionDe(etablissement) === "directeur" ? (
          <button
            ref={boutonModifier}
            type="button"
            onClick={() => {
              setAnnonce("");
              setEdition(true);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Pencil aria-hidden="true" className="h-4 w-4" />
            Modifier le profil
            <span className="sr-only"> de {etablissement.nom}</span>
          </button>
          ) : null}
        </div>
      )}
      {edition ? null : (
        <LogoEtablissement
          etablissementId={etablissement.id}
          modifiable={["directeur", "censeur"].includes(fonctionDe(etablissement))}
          nom={etablissement.nom}
        />
      )}
    </article>
  );
}
