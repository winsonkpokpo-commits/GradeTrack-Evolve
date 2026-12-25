"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Lock, Plus, Sparkles } from "lucide-react";

import { boutonErreur, petitAction } from "@/components/ui/boutons";
import {
  creerMatierePersonnelle,
  creerNote,
  creerTrimestrePersonnel,
  emettreMiseAJourNotes,
  fetchMatieres,
  fetchTrimestres,
  type MatiereOption,
  type TrimestreOption,
  type TypeEvaluation,
} from "@/lib/api/notes";
import { fetchLiaisonsScolaires } from "@/lib/api/ecole";
import { ChoixCalendrier } from "@/components/notes/choix-calendrier";
import { jourIso, periodeDe, periodesOffice } from "@/lib/notes/periodes";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const SUGGESTIONS_TYPES = ["devoir", "controle", "examen", "tp", "oral", "autre"];

const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

/** Période du jour, choisie d'avance dans le menu. */
function periodeDuJour(periodes: TrimestreOption[]): string {
  return periodeDe({ trimestreId: null, dateEvaluation: jourIso() }, periodesOffice(periodes))?.id ?? "";
}

function badgeAppreciation(t: Traducteur, valeurStr: string): {
  label: string;
  className: string;
} | null {
  const val = Number(valeurStr);
  if (valeurStr.trim() === "" || Number.isNaN(val)) return null;
  if (val < 0 || val > 20) return null;
  if (val >= 16) {
    return {
      label: t("Très bien"),
      className: "bg-sauge text-sauge-fonce",
    };
  }
  if (val >= 14) {
    return {
      label: t("Bien"),
      className: "bg-sauge text-sauge-fonce",
    };
  }
  if (val >= 12) {
    return {
      label: t("Assez bien"),
      className: "bg-indigo-100 text-indigo-900",
    };
  }
  if (val >= 10) {
    return {
      label: t("Passable"),
      className: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
    };
  }
  return {
    label: t("À renforcer"),
    className: "bg-sable text-indigo-900",
  };
}

/**
 * Formulaire de saisie d'une note élève.
 */
export function FormulaireSaisieNote() {
  const t = useT();
  const [matieres, setMatieres] = useState<MatiereOption[]>([]);
  const [trimestres, setTrimestres] = useState<TrimestreOption[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreurMenus, setErreurMenus] = useState<string | null>(null);
  const [liaisonScolaireActive, setLiaisonScolaireActive] = useState(false);

  const [matiereId, setMatiereId] = useState("");
  const [ajoutMatiereOuvert, setAjoutMatiereOuvert] = useState(false);
  const [nomNouvelleMatiere, setNomNouvelleMatiere] = useState("");
  const [envoiMatiere, setEnvoiMatiere] = useState(false);
  const [erreurMatiere, setErreurMatiere] = useState<string | null>(null);
  const [succesMatiere, setSuccesMatiere] = useState<string | null>(null);
  const [trimestreId, setTrimestreId] = useState("");
  const [ajoutTrimestreOuvert, setAjoutTrimestreOuvert] = useState(false);
  const [nomNouveauTrimestre, setNomNouveauTrimestre] = useState("");
  const [dateDebutNouveauTrimestre, setDateDebutNouveauTrimestre] = useState("");
  const [dateFinNouveauTrimestre, setDateFinNouveauTrimestre] = useState("");
  const [envoiTrimestre, setEnvoiTrimestre] = useState(false);
  const [erreurTrimestre, setErreurTrimestre] = useState<string | null>(null);
  const [succesTrimestre, setSuccesTrimestre] = useState<string | null>(null);
  const [valeur, setValeur] = useState("");
  const [typeEvaluation, setTypeEvaluation] =
    useState<TypeEvaluation>("devoir");
  const [coefficient, setCoefficient] = useState("1");
  const [commentaire, setCommentaire] = useState("");

  const [envoi, setEnvoi] = useState(false);
  const [erreurEnvoi, setErreurEnvoi] = useState<string | null>(null);
  const [succes, setSucces] = useState(false);

  const chargerMenus = useCallback(async () => {
    setChargement(true);
    setErreurMenus(null);
    try {
      const [matieresChargees, trimestresCharges, liaisons] = await Promise.all([
        fetchMatieres(),
        fetchTrimestres(),
        fetchLiaisonsScolaires(),
      ]);
      setMatieres(matieresChargees);
      setTrimestres(trimestresCharges);
      setTrimestreId(periodeDuJour(trimestresCharges));
      setLiaisonScolaireActive(
        liaisons.some((liaison) => liaison.statut === "actif"),
      );
    } catch (erreur) {
      setErreurMenus(
        erreur instanceof Error ? erreur.message : t("Erreur inconnue."),
      );
    } finally {
      setChargement(false);
    }
  }, [t]);

  useEffect(() => {
    void chargerMenus();
  }, [chargerMenus]);

  async function gererCreationMatiere() {
    const nom = nomNouvelleMatiere.trim();
    setErreurMatiere(null);
    setSuccesMatiere(null);
    if (nom === "") {
      setErreurMatiere(t("Saisissez le nom de la matière."));
      return;
    }

    setEnvoiMatiere(true);
    try {
      const matiereCreee = await creerMatierePersonnelle(nom);
      setMatieres((actuelles) =>
        [...actuelles, matiereCreee].sort((a, b) =>
          a.nom.localeCompare(b.nom, "fr"),
        ),
      );
      setMatiereId(matiereCreee.id);
      setNomNouvelleMatiere("");
      setAjoutMatiereOuvert(false);
      setSuccesMatiere(
        t("Matière « {0} » ajoutée et sélectionnée.", matiereCreee.nom),
      );
      emettreMiseAJourNotes();
    } catch (erreur) {
      setErreurMatiere(
        erreur instanceof Error ? erreur.message : t("Erreur inconnue."),
      );
    } finally {
      setEnvoiMatiere(false);
    }
  }

  async function gererCreationTrimestre() {
    const nom = nomNouveauTrimestre.trim();
    setErreurTrimestre(null);
    setSuccesTrimestre(null);
    if (nom === "") {
      setErreurTrimestre(t("Saisissez le nom de la période."));
      return;
    }

    setEnvoiTrimestre(true);
    try {
      const trimestreCree = await creerTrimestrePersonnel(
        nom,
        dateDebutNouveauTrimestre || null,
        dateFinNouveauTrimestre || null,
      );
      setTrimestres((actuels) =>
        [...actuels, trimestreCree].sort(
          (a, b) =>
            (a.dateDebut ?? "9999-12-31").localeCompare(
              b.dateDebut ?? "9999-12-31",
            ) || a.nom.localeCompare(b.nom, "fr"),
        ),
      );
      setTrimestreId(trimestreCree.id);
      setNomNouveauTrimestre("");
      setDateDebutNouveauTrimestre("");
      setDateFinNouveauTrimestre("");
      setAjoutTrimestreOuvert(false);
      setSuccesTrimestre(
        t("Période « {0} » ajoutée et sélectionnée.", trimestreCree.nom),
      );
    } catch (erreur) {
      setErreurTrimestre(
        erreur instanceof Error ? erreur.message : t("Erreur inconnue."),
      );
    } finally {
      setEnvoiTrimestre(false);
    }
  }

  async function gererSoumission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreurEnvoi(null);
    setSucces(false);

    if (!matiereId || valeur.trim() === "") {
      setErreurEnvoi(t("Sélectionnez une matière et saisissez une valeur."));
      return;
    }

    setEnvoi(true);
    try {
      await creerNote({
        matiereId,
        trimestreId: trimestreId === "" ? null : trimestreId,
        valeur: Number(valeur),
        typeEvaluation,
        coefficient: Number(coefficient),
        commentaire: commentaire.trim() === "" ? null : commentaire,
      });
      setValeur("");
      setSucces(true);
      emettreMiseAJourNotes();
    } catch (erreur) {
      setErreurEnvoi(
        erreur instanceof Error ? erreur.message : t("Erreur inconnue."),
      );
    } finally {
      setEnvoi(false);
    }
  }

  if (chargement) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">{t("Chargement des menus…")}</p>
        <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (erreurMenus) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4"
      >
        <p className="text-sm text-red-700">{erreurMenus}</p>
        <button
          type="button"
          onClick={() => void chargerMenus()}
          className={`mt-3 ${boutonErreur}`}
        >
          {t("Réessayer")}
        </button>
      </div>
    );
  }

  if (liaisonScolaireActive) {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-3xl bg-sauge p-5"
        data-verrou
      >
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sauge-fonce text-white">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="font-semibold text-slate-900">
            {t("Saisie manuelle désactivée")}
          </p>
          <p className="mt-1 text-sm leading-5 text-slate-700">
            {t("Vous disposez d’une liaison scolaire active. Les notes officielles sont chargées par votre établissement ; vos anciennes notes personnelles restent consultables.")}
          </p>
        </div>
      </div>
    );
  }

  const calendrier = periodesOffice(trimestres)[0]?.calendrier;
  const appreciation = badgeAppreciation(t, valeur);

  return (
    <form onSubmit={gererSoumission} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
        <div>
          <label
            htmlFor="note-matiere"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            {t("Matière")}
          </label>
          <select
            id="note-matiere"
            value={matiereId}
            onChange={(event) => setMatiereId(event.target.value)}
            required
            className={inputClass}
          >
            <option value="">{t("Choisir une matière")}</option>
            {matieres.map((matiere) => (
              <option key={matiere.id} value={matiere.id}>
                {t(matiere.nom)}
                {matiere.code ? ` (${matiere.code})` : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-expanded={ajoutMatiereOuvert}
            aria-controls="note-matiere-personnelle"
            onClick={() => {
              setAjoutMatiereOuvert((ouvert) => !ouvert);
              setErreurMatiere(null);
              setSuccesMatiere(null);
            }}
            className={`mt-2 ${petitAction}`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {ajoutMatiereOuvert
              ? t("Annuler l'ajout")
              : t("Ajouter une matière personnelle")}
          </button>
          <fieldset
            id="note-matiere-personnelle"
            hidden={!ajoutMatiereOuvert}
            className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
          >
            <legend className="px-1 text-xs font-semibold text-slate-700">
              {t("Nouvelle matière")}
            </legend>
            <label
              htmlFor="note-nouvelle-matiere"
              className="block text-sm font-medium text-slate-700"
            >
              {t("Nom de la matière personnelle")}
            </label>
            <input
              id="note-nouvelle-matiere"
              name="matiere_personnelle_nom"
              type="text"
              maxLength={80}
              value={nomNouvelleMatiere}
              onChange={(event) => {
                setNomNouvelleMatiere(event.target.value);
                setErreurMatiere(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void gererCreationMatiere();
                }
              }}
              aria-required="true"
              aria-invalid={erreurMatiere ? true : undefined}
              aria-describedby={
                erreurMatiere
                  ? "note-nouvelle-matiere-aide note-nouvelle-matiere-erreur"
                  : "note-nouvelle-matiere-aide"
              }
              disabled={envoiMatiere}
              className={inputClass}
            />
            <p
              id="note-nouvelle-matiere-aide"
              className="text-sm text-slate-700"
            >
              {t("Elle sera privée à votre compte et réutilisable pour vos notes.")}
            </p>
            {erreurMatiere ? (
              <p
                id="note-nouvelle-matiere-erreur"
                role="alert"
                className="text-sm text-red-700"
              >
                {erreurMatiere}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void gererCreationMatiere()}
              disabled={envoiMatiere}
              className="rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {envoiMatiere ? t("Création…") : t("Créer et sélectionner")}
            </button>
          </fieldset>
          {succesMatiere ? (
            <p role="status" className="mt-2 text-xs font-medium text-emerald-700">
              {succesMatiere}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="note-trimestre"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            {t("Période")}{" "}
            <span className="font-normal text-slate-600">{t("(optionnel)")}</span>
          </label>
          <select
            id="note-trimestre"
            value={trimestreId}
            onChange={(event) => setTrimestreId(event.target.value)}
            className={inputClass}
          >
            <option value="">{t("Aucune période")}</option>
            {trimestres.map((trimestre) => (
              <option key={trimestre.id} value={trimestre.id}>
                {t(trimestre.nom)}
              </option>
            ))}
          </select>
          {calendrier ? (
            <div className="mt-2">
              <ChoixCalendrier
                actuel={calendrier}
                onChange={(periodes) => {
                  setTrimestres(periodes);
                  setTrimestreId(periodeDuJour(periodes));
                }}
              />
            </div>
          ) : null}
          <button
            type="button"
            aria-expanded={ajoutTrimestreOuvert}
            aria-controls="note-trimestre-personnel"
            onClick={() => {
              setAjoutTrimestreOuvert((ouvert) => !ouvert);
              setErreurTrimestre(null);
              setSuccesTrimestre(null);
            }}
            className={`mt-2 ${petitAction}`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {ajoutTrimestreOuvert
              ? t("Annuler l'ajout")
              : t("Ajouter une période personnelle")}
          </button>
          <fieldset
            id="note-trimestre-personnel"
            hidden={!ajoutTrimestreOuvert}
            className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
          >
            <legend className="px-1 text-xs font-semibold text-slate-700">
              {t("Nouvelle période")}
            </legend>
            <label
              htmlFor="note-nouveau-trimestre"
              className="block text-sm font-medium text-slate-700"
            >
              {t("Nom de la période")}
            </label>
            <input
              id="note-nouveau-trimestre"
              name="trimestre_personnel_nom"
              type="text"
              maxLength={80}
              required={ajoutTrimestreOuvert}
              value={nomNouveauTrimestre}
              onChange={(event) => {
                setNomNouveauTrimestre(event.target.value);
                setErreurTrimestre(null);
              }}
              aria-invalid={erreurTrimestre ? true : undefined}
              aria-describedby={
                erreurTrimestre
                  ? "note-nouveau-trimestre-aide note-nouveau-trimestre-erreur"
                  : "note-nouveau-trimestre-aide"
              }
              disabled={envoiTrimestre}
              className={inputClass}
            />
            <p
              id="note-nouveau-trimestre-aide"
              className="text-sm text-slate-700"
            >
              {t("Facultatif : ajoutez des dates pour mieux organiser vos notes.")}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="note-nouveau-trimestre-debut"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  {t("Date de début (optionnelle)")}
                </label>
                <input
                  id="note-nouveau-trimestre-debut"
                  name="trimestre_personnel_date_debut"
                  type="date"
                  value={dateDebutNouveauTrimestre}
                  onChange={(event) =>
                    setDateDebutNouveauTrimestre(event.target.value)
                  }
                  disabled={envoiTrimestre}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="note-nouveau-trimestre-fin"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  {t("Date de fin (optionnelle)")}
                </label>
                <input
                  id="note-nouveau-trimestre-fin"
                  name="trimestre_personnel_date_fin"
                  type="date"
                  value={dateFinNouveauTrimestre}
                  onChange={(event) =>
                    setDateFinNouveauTrimestre(event.target.value)
                  }
                  disabled={envoiTrimestre}
                  className={inputClass}
                />
              </div>
            </div>
            {erreurTrimestre ? (
              <p
                id="note-nouveau-trimestre-erreur"
                role="alert"
                className="text-sm text-red-700"
              >
                {erreurTrimestre}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void gererCreationTrimestre()}
              disabled={envoiTrimestre}
              className="rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {envoiTrimestre ? t("Création…") : t("Créer et sélectionner")}
            </button>
          </fieldset>
          {succesTrimestre ? (
            <p role="status" className="mt-2 text-xs font-medium text-emerald-700">
              {succesTrimestre}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="note-valeur"
              className="block text-sm font-medium text-slate-700"
            >
              {t("Valeur")}
            </label>
            {appreciation ? (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${appreciation.className}`}
              >
                {appreciation.label}
              </span>
            ) : null}
          </div>
          <input
            id="note-valeur"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={valeur}
            onChange={(event) => setValeur(event.target.value)}
            placeholder="ex. 14.5"
            required
            className={`${inputClass} tabular-nums font-semibold`}
          />
          <p className="mt-1 text-xs text-slate-600">
            {t("Sur 20. Exemple : 14,5.")}
          </p>
        </div>

        <div>
          <label
            htmlFor="note-coefficient"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            {t("Coefficient")}
          </label>
          <input
            id="note-coefficient"
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0.5"
            value={coefficient}
            onChange={(event) => setCoefficient(event.target.value)}
            className={`${inputClass} tabular-nums`}
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="note-type-evaluation"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          {t("Type d'évaluation")}
        </label>
        <input
          id="note-type-evaluation"
          name="type_evaluation"
          type="text"
          list="note-types-evaluation"
          value={typeEvaluation}
          onChange={(event) => setTypeEvaluation(event.target.value)}
          maxLength={50}
          required
          aria-describedby="note-type-evaluation-aide"
          className={inputClass}
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SUGGESTIONS_TYPES.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setTypeEvaluation(suggestion)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition ${
                typeEvaluation.toLowerCase() === suggestion
                  ? "bg-indigo-700 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {t(suggestion)}
            </button>
          ))}
        </div>
        <datalist id="note-types-evaluation">
          {SUGGESTIONS_TYPES.map((valeurType) => (
            <option key={valeurType} value={valeurType}>
              {t(valeurType)}
            </option>
          ))}
        </datalist>
        <p
          id="note-type-evaluation-aide"
          className="mt-1 text-sm text-slate-700"
        >
          {t("Choisissez une suggestion ou saisissez un autre type (50 caractères maximum).")}
        </p>
      </div>

      <div>
        <label
          htmlFor="note-commentaire"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          {t("Commentaire")}{" "}
          <span className="font-normal text-slate-600">{t("(optionnel)")}</span>
        </label>
        <textarea
          id="note-commentaire"
          value={commentaire}
          onChange={(event) => setCommentaire(event.target.value)}
          rows={2}
          placeholder={t("Points à revoir, chapitre évalué…")}
          className={inputClass}
        />
      </div>

      {erreurEnvoi ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {erreurEnvoi}
        </p>
      ) : null}
      {succes ? (
        <p className="flex items-center gap-2 rounded-xl bg-sauge p-3 text-sm text-indigo-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("Note enregistrée : elle apparaît dans la liste ci-dessous.")}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={envoi}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        {envoi ? t("Enregistrement…") : t("Enregistrer la note")}
      </button>
    </form>
  );
}
