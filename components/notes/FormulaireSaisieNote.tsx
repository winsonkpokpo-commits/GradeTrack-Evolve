"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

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

/**
 * Formulaire de saisie d'une note élève.
 *
 * Les menus matière et trimestre sont alimentés par les endpoints des
 * étapes 3.1 / 3.2 (GET /matieres, GET /trimestres). Aucune validation
 * métier côté client : les règles (échelle 0-20, droits, cohérence de
 * classe) sont appliquées par le backend et leurs erreurs affichées.
 */
export function FormulaireSaisieNote() {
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
      setLiaisonScolaireActive(liaisons.some((liaison) => liaison.statut === "actif"));
    } catch (erreur) {
      setErreurMenus(
        erreur instanceof Error ? erreur.message : "Erreur inconnue.",
      );
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void chargerMenus();
  }, [chargerMenus]);

  async function gererCreationMatiere() {
    const nom = nomNouvelleMatiere.trim();
    setErreurMatiere(null);
    setSuccesMatiere(null);
    if (nom === "") {
      setErreurMatiere("Saisissez le nom de la matière.");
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
      setSuccesMatiere(`Matière « ${matiereCreee.nom} » ajoutée et sélectionnée.`);
      emettreMiseAJourNotes();
    } catch (erreur) {
      setErreurMatiere(
        erreur instanceof Error ? erreur.message : "Erreur inconnue.",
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
      setErreurTrimestre("Saisissez le nom de la période.");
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
      setSuccesTrimestre(`Période « ${trimestreCree.nom} » ajoutée et sélectionnée.`);
    } catch (erreur) {
      setErreurTrimestre(
        erreur instanceof Error ? erreur.message : "Erreur inconnue.",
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
      setErreurEnvoi("Sélectionnez une matière et saisissez une valeur.");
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
        erreur instanceof Error ? erreur.message : "Erreur inconnue.",
      );
    } finally {
      setEnvoi(false);
    }
  }

  if (chargement) {
    return <p className="text-sm text-slate-500">Chargement des menus…</p>;
  }

  if (erreurMenus) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 p-4"
      >
        <p className="text-sm text-red-700">{erreurMenus}</p>
        <button
          type="button"
          onClick={() => void chargerMenus()}
          className="mt-2 text-sm font-medium text-red-700 underline hover:text-red-900"
        >
          Réessayer
        </button>
      </div>
    );
  }

  if (liaisonScolaireActive) {
    return (
      <div
        role="status"
        className="rounded-lg border border-indigo-200 bg-indigo-50 p-4"
      >
        <p className="font-medium text-indigo-950">
          Saisie manuelle désactivée
        </p>
        <p className="mt-1 text-sm text-indigo-900">
          Vous disposez d’une liaison scolaire active. Les notes officielles
          sont chargées par votre établissement ; vos anciennes notes
          personnelles restent consultables.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={gererSoumission} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="note-matiere"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Matière
          </label>
          <select
            id="note-matiere"
            value={matiereId}
            onChange={(event) => setMatiereId(event.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="">— Choisir une matière —</option>
            {matieres.map((matiere) => (
              <option key={matiere.id} value={matiere.id}>
                {matiere.nom}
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
            className="mt-2 text-sm font-medium text-indigo-700 underline hover:text-indigo-900"
          >
            {ajoutMatiereOuvert
              ? "Annuler l'ajout"
              : "Ajouter une matière personnelle"}
          </button>
          <fieldset
            id="note-matiere-personnelle"
            hidden={!ajoutMatiereOuvert}
            className="mt-3 space-y-2 rounded-lg border border-slate-200 p-3"
          >
            <legend className="px-1 text-sm font-medium text-slate-700">
              Nouvelle matière
            </legend>
            <label
              htmlFor="note-nouvelle-matiere"
              className="block text-sm text-slate-700"
            >
              Nom de la matière personnelle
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <p
              id="note-nouvelle-matiere-aide"
              className="text-xs text-slate-500"
            >
              Elle sera privée à votre compte et réutilisable pour vos notes.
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
              className="rounded-lg border border-indigo-300 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {envoiMatiere ? "Création…" : "Créer et sélectionner"}
            </button>
          </fieldset>
          {succesMatiere ? (
            <p role="status" className="mt-2 text-sm text-emerald-700">
              {succesMatiere}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="note-trimestre"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Trimestre{" "}
            <span className="font-normal text-slate-400">(optionnel)</span>
          </label>
          <select
            id="note-trimestre"
            value={trimestreId}
            onChange={(event) => setTrimestreId(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="">— Aucun trimestre —</option>
            {trimestres.map((trimestre) => (
              <option key={trimestre.id} value={trimestre.id}>
                {trimestre.nom}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-expanded={ajoutTrimestreOuvert}
            aria-controls="note-trimestre-personnel"
            onClick={() => {
              setAjoutTrimestreOuvert((ouvert) => !ouvert);
              setErreurTrimestre(null);
              setSuccesTrimestre(null);
            }}
            className="mt-2 text-sm font-medium text-indigo-700 underline hover:text-indigo-900"
          >
            {ajoutTrimestreOuvert
              ? "Annuler l'ajout"
              : "Ajouter une période personnelle"}
          </button>
          <fieldset
            id="note-trimestre-personnel"
            hidden={!ajoutTrimestreOuvert}
            className="mt-3 space-y-2 rounded-lg border border-slate-200 p-3"
          >
            <legend className="px-1 text-sm font-medium text-slate-700">
              Nouvelle période
            </legend>
            <label
              htmlFor="note-nouveau-trimestre"
              className="block text-sm text-slate-700"
            >
              Nom de la période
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <p
              id="note-nouveau-trimestre-aide"
              className="text-xs text-slate-500"
            >
              Facultatif : ajoutez des dates pour mieux organiser vos notes.
            </p>
            <label
              htmlFor="note-nouveau-trimestre-debut"
              className="block text-sm text-slate-700"
            >
              Date de début (optionnelle)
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <label
              htmlFor="note-nouveau-trimestre-fin"
              className="block text-sm text-slate-700"
            >
              Date de fin (optionnelle)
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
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
              className="rounded-lg border border-indigo-300 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {envoiTrimestre ? "Création…" : "Créer et sélectionner"}
            </button>
          </fieldset>
          {succesTrimestre ? (
            <p role="status" className="mt-2 text-sm text-emerald-700">
              {succesTrimestre}
            </p>
          ) : null}
        </div>
      </div>

      <div className="sm:w-1/2">
        <label
          htmlFor="note-valeur"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Valeur
        </label>
        <input
          id="note-valeur"
          type="number"
          inputMode="decimal"
          step="0.01"
          value={valeur}
          onChange={(event) => setValeur(event.target.value)}
          placeholder="ex. 14.5"
          required
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <p className="mt-1 text-xs text-slate-400">
          Les contrôles métier (échelle, droits) sont appliqués par le serveur.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="note-type-evaluation"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Type d'évaluation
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
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <datalist id="note-types-evaluation">
            {["devoir", "controle", "examen", "tp", "oral", "autre"].map(
              (valeurType) => (
                <option key={valeurType} value={valeurType}>
                  {valeurType}
                </option>
              ),
            )}
          </datalist>
          <p
            id="note-type-evaluation-aide"
            className="mt-1 text-xs text-slate-500"
          >
            Choisissez une suggestion ou saisissez un autre type (50 caractères
            maximum).
          </p>
        </div>

        <div>
          <label
            htmlFor="note-coefficient"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Coefficient
          </label>
          <input
            id="note-coefficient"
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0.5"
            value={coefficient}
            onChange={(event) => setCoefficient(event.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="note-commentaire"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Commentaire{" "}
          <span className="font-normal text-slate-400">(optionnel)</span>
        </label>
        <textarea
          id="note-commentaire"
          value={commentaire}
          onChange={(event) => setCommentaire(event.target.value)}
          rows={3}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      {erreurEnvoi ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {erreurEnvoi}
        </p>
      ) : null}
      {succes ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          Note enregistrée : elle apparaît dans la liste ci-dessous.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={envoi}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {envoi ? "Enregistrement…" : "Enregistrer la note"}
      </button>
    </form>
  );
}

