"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { BookOpen, Layers, NotebookPen, Pencil, Target, X } from "lucide-react";

import { boutonAction, petitNeutre } from "@/components/ui/boutons";
import {
  conseilObjectif,
  fixerObjectif,
  formaterNote,
  lireNoteSur20,
  retirerObjectif,
  type MaitriseMatiere,
} from "@/lib/api/maitrise";

/** Objectifs proposés en un geste. */
const RAPIDES = [10, 12, 14, 16];

/** Dans un cahier ouvert : objectif, note à viser, fiches et carnets de la matière. */
export function SuiviMatiere({ ligne, onChange }: { ligne: MaitriseMatiere; onChange: (message: string) => Promise<void> }) {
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
    await fixer(note);
  }

  async function fixer(note: number) {
    setEnvoi(true);
    setErreur(null);
    try {
      await fixerObjectif(ligne.matiere_id, note);
      setValeur(formaterNote(note));
      setInvalide(false);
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

  return (
    <section aria-label={`Objectif et fiches en ${ligne.matiere_nom}`}>
      {edition ? (
        <form className="flex flex-wrap items-end gap-2 rounded-xl bg-indigo-50 p-3" onSubmit={enregistrer} aria-label={`Objectif en ${ligne.matiere_nom}`}>
          <div className="grid w-full grid-cols-4 gap-2" role="group" aria-label="Choisir en un geste">
            {RAPIDES.map((n) => (
              <button
                key={n}
                type="button"
                disabled={envoi}
                onClick={() => void fixer(n)}
                aria-label={`Viser ${n} sur 20`}
                className="min-h-11 rounded-xl border border-indigo-300 bg-white text-base font-bold text-indigo-800 hover:border-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
              >
                {n}
              </button>
            ))}
          </div>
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
              className="min-h-11 w-40 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base placeholder:text-slate-500"
            />
          </div>
          <button type="submit" disabled={envoi} className="min-h-11 rounded-xl bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-60">
            Enregistrer l’objectif
          </button>
          <button type="button" onClick={() => setEdition(false)} className="min-h-11 rounded-xl px-3 text-sm font-semibold text-slate-700 hover:bg-indigo-100">
            Annuler
          </button>
          {invalide ? (
            <p id={`${id}-erreur`} className="w-full text-sm text-rose-700">
              Erreur : écrivez une note entre 0 et 20, par exemple 12 ou 12,5.
            </p>
          ) : null}
        </form>
      ) : (
        <div className="space-y-3 text-sm">
          {ligne.objectif !== null ? <Jauge moyenne={ligne.moyenne} objectif={ligne.objectif} atteint={ligne.objectif_atteint === true} /> : null}
          {conseil ? (
            <p className={ligne.objectif_atteint ? "text-emerald-800" : "text-slate-800"}>
              {ligne.objectif_atteint ? "Objectif atteint. " : null}
              {conseil}
            </p>
          ) : null}
          {ligne.objectif === null ? (
            <button
              type="button"
              onClick={() => setEdition(true)}
              className={`w-full ${boutonAction}`}
            >
              <Target aria-hidden="true" className="h-4 w-4" />
              Fixer un objectif
            </button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEdition(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-50 px-4 font-semibold text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-100"
              >
                <Pencil aria-hidden="true" className="h-4 w-4" />
                Modifier l’objectif
              </button>
              <button
                type="button"
                onClick={retirer}
                disabled={envoi}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <X aria-hidden="true" className="h-4 w-4" />
                Retirer l’objectif
              </button>
            </div>
          )}
        </div>
      )}
      {erreur ? <p className="mt-2 text-sm text-rose-700">{erreur}</p> : null}

      <div className="mt-5 text-sm text-slate-700">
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
          <p className="mt-3">
            <Link className={`w-full ${boutonAction}`} href="/dashboard/revisions">
              <Layers aria-hidden="true" className="h-4 w-4 shrink-0" />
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
          <ul aria-label={`Carnets de ${ligne.matiere_nom}`} className="mt-3 flex flex-wrap gap-2">
            {ligne.carnets.map((c) => (
              <li className="min-w-0" key={c.id}>
                <Link className={`max-w-full ${petitNeutre}`} href={`/dashboard/carnets/${encodeURIComponent(c.id)}`}>
                  <BookOpen aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-700" />
                  <span className="truncate">{c.titre}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-3">
            <Link className={`w-full ${boutonAction}`} href="/dashboard/carnets">
              <NotebookPen aria-hidden="true" className="h-4 w-4 shrink-0" />
              Créer un carnet pour cette matière
            </Link>
            <p className="mt-1.5 text-center text-xs text-slate-600">Eureka en tirera fiches et quiz.</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** La moyenne sur 20 et le repère de l'objectif. Les deux nombres sont aussi écrits. */
function Jauge({ moyenne, objectif, atteint }: { moyenne: number | null; objectif: number; atteint: boolean }) {
  return (
    <div>
      <p className="flex items-center gap-1.5 font-semibold text-slate-900">
        <Target aria-hidden="true" className="h-4 w-4 text-indigo-700" />
        Objectif : {formaterNote(objectif)}/20
      </p>
      <div aria-hidden="true" className="relative mt-2 h-3 rounded-full bg-slate-200">
        <div
          className={`h-full rounded-full ${atteint ? "bg-emerald-600" : "bg-indigo-600"}`}
          style={{ width: `${((moyenne ?? 0) / 20) * 100}%` }}
        />
        <span
          className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-slate-900 ring-2 ring-white"
          style={{ left: `${(objectif / 20) * 100}%` }}
        />
      </div>
    </div>
  );
}
