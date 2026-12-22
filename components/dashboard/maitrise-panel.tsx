"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import {
  conseilObjectif,
  fetchMaitrise,
  fixerObjectif,
  formaterNote,
  lireNoteSur20,
  retirerObjectif,
  type MaitriseMatiere,
} from "@/lib/api/maitrise";

export function MaitrisePanel() {
  const [lignes, setLignes] = useState<MaitriseMatiere[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");

  async function charger() {
    try {
      setLignes(await fetchMaitrise());
      setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Impossible de charger la maîtrise par matière.");
    }
  }

  useEffect(() => {
    void charger();
  }, []);

  async function apresChangement(message: string) {
    await charger();
    setAnnonce(message);
  }

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 id="maitrise-titre" className="text-lg font-semibold text-slate-900">
        Maîtrise par matière
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Fixez une moyenne visée : GradeTrack calcule la note à viser au prochain devoir et suit vos fiches.
      </p>
      <p className="sr-only" role="status">
        {annonce}
      </p>

      {erreur ? (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{erreur}</p>
      ) : lignes === null ? (
        <ul aria-busy="true" aria-hidden="true" className="skeleton mt-4 grid gap-4 md:grid-cols-2" inert>
          {[0, 1].map((n) => (
            <li key={n} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="w-1/3 font-semibold">Matière</h3>
                <p className="w-1/4 text-sm">Moyenne</p>
              </div>
              <div className="mt-3 space-y-1 text-sm">
                <p>Note à viser au prochain devoir</p>
                <p>Fixer un objectif</p>
              </div>
            </li>
          ))}
        </ul>
      ) : lignes.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          Ajoutez une note ou{" "}
          <Link className="font-semibold text-indigo-700 underline" href="/dashboard/carnets">
            créez un carnet lié à une matière
          </Link>{" "}
          pour voir votre maîtrise ici.
        </p>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2" aria-label="Matières">
          {lignes.map((ligne) => (
            <CarteMatiere key={ligne.matiere_id} ligne={ligne} onChange={apresChangement} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CarteMatiere({ ligne, onChange }: { ligne: MaitriseMatiere; onChange: (message: string) => Promise<void> }) {
  const id = useId();
  const champ = useRef<HTMLInputElement>(null);
  const [edition, setEdition] = useState(false);
  const [valeur, setValeur] = useState(ligne.objectif !== null ? formaterNote(ligne.objectif) : "");
  const [invalide, setInvalide] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const conseil = conseilObjectif(ligne);

  useEffect(() => {
    if (edition) champ.current?.focus();
  }, [edition]);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    const note = lireNoteSur20(valeur);
    if (note === null) {
      setInvalide(true);
      champ.current?.focus();
      return;
    }
    setEnvoi(true);
    setErreur(null);
    try {
      await fixerObjectif(ligne.matiere_id, note);
      setEdition(false);
      await onChange(`Objectif de ${ligne.matiere_nom} fixé à ${formaterNote(note)}.`);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally {
      setEnvoi(false);
    }
  }

  async function retirer() {
    setEnvoi(true);
    setErreur(null);
    try {
      await retirerObjectif(ligne.matiere_id);
      setValeur("");
      setEdition(false);
      await onChange(`Objectif de ${ligne.matiere_nom} retiré.`);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Suppression impossible.");
    } finally {
      setEnvoi(false);
    }
  }

  const ton =
    ligne.objectif === null
      ? "border-slate-200"
      : ligne.objectif_atteint
        ? "border-emerald-200"
        : "border-amber-200";

  return (
    <li className={`rounded-2xl border ${ton} bg-white p-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={`${id}-nom`} className="font-semibold text-slate-900">
          {ligne.matiere_nom}
        </h3>
        <p className="text-sm text-slate-700">
          {ligne.moyenne !== null ? (
            <>
              Moyenne <strong>{formaterNote(ligne.moyenne)}</strong>/20
            </>
          ) : (
            "Pas encore de note"
          )}
        </p>
      </div>

      {edition ? (
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={enregistrer} aria-label={`Objectif en ${ligne.matiere_nom}`}>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${id}-objectif`} className="text-sm font-medium text-slate-700">
              Moyenne visée (sur 20)
            </label>
            <input
              ref={champ}
              id={`${id}-objectif`}
              name="moyenne_visee"
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              placeholder="Exemple : 12"
              value={valeur}
              aria-invalid={invalide}
              aria-describedby={invalide ? `${id}-erreur` : undefined}
              onChange={(e) => {
                setValeur(e.target.value);
                if (invalide) setInvalide(false);
              }}
              className="w-32 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base placeholder:text-slate-400"
            />
          </div>
          <button type="submit" disabled={envoi} className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
            Enregistrer l’objectif
          </button>
          <button type="button" onClick={() => setEdition(false)} className="rounded-xl px-3 py-2 text-sm text-slate-700 underline">
            Annuler
          </button>
          {invalide ? (
            <p id={`${id}-erreur`} className="w-full text-sm text-rose-700">
              Erreur : écrivez une note entre 0 et 20, par exemple 12 ou 12,5.
            </p>
          ) : null}
        </form>
      ) : (
        <div className="mt-3 space-y-1 text-sm">
          {conseil ? (
            <p className={ligne.objectif_atteint ? "text-emerald-800" : "text-slate-800"}>
              {ligne.objectif_atteint ? "✓ Objectif atteint. " : null}
              {conseil}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setEdition(true)} className="font-semibold text-indigo-700 underline">
              {ligne.objectif === null ? "Fixer un objectif" : `Objectif : ${formaterNote(ligne.objectif)} — modifier`}
            </button>
            {ligne.objectif !== null ? (
              <button type="button" onClick={retirer} disabled={envoi} className="text-slate-600 underline">
                Retirer l’objectif
              </button>
            ) : null}
          </div>
        </div>
      )}
      {erreur ? <p className="mt-2 text-sm text-rose-700">{erreur}</p> : null}

      <div className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-700">
        {ligne.fiches_total > 0 ? (
          <>
            <label htmlFor={`${id}-fiches`} className="block">
              {ligne.fiches_maitrisees} fiche{ligne.fiches_maitrisees > 1 ? "s" : ""} maîtrisée
              {ligne.fiches_maitrisees > 1 ? "s" : ""} sur {ligne.fiches_total}
            </label>
            <progress id={`${id}-fiches`} className="mt-1 w-full" max={ligne.fiches_total} value={ligne.fiches_maitrisees} />
          </>
        ) : null}
        {ligne.fiches_a_reviser > 0 ? (
          <p className="mt-2">
            <Link className="font-semibold text-indigo-700 underline" href="/dashboard/revisions">
              {ligne.fiches_a_reviser} fiche{ligne.fiches_a_reviser > 1 ? "s" : ""} à réviser aujourd’hui
            </Link>
          </p>
        ) : null}
        {ligne.dernier_quiz ? (
          <p className="mt-2">
            Dernier quiz : {ligne.dernier_quiz.nb_correctes}/{ligne.dernier_quiz.nb_questions}
          </p>
        ) : null}
        {ligne.carnets.length > 0 ? (
          <p className="mt-2">
            Carnet{ligne.carnets.length > 1 ? "s" : ""} :{" "}
            {ligne.carnets.map((c, i) => (
              <span key={c.id}>
                {i > 0 ? ", " : null}
                <Link className="text-indigo-700 underline" href={`/dashboard/carnets/${encodeURIComponent(c.id)}`}>
                  {c.titre}
                </Link>
              </span>
            ))}
          </p>
        ) : (
          <p className="mt-2">
            <Link className="text-indigo-700 underline" href="/dashboard/carnets">
              Créer un carnet pour cette matière
            </Link>{" "}
            : l’IA en tirera fiches et quiz.
          </p>
        )}
      </div>
    </li>
  );
}
