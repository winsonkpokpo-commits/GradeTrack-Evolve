"use client";

import { useId, useMemo, useState } from "react";
import { AlertTriangle, PenLine, UsersRound } from "lucide-react";

import { GraphesClasse } from "@/components/school/graphes-classe";
import type { EleveClasse, MaquetteItem, NoteOfficielle, TrimestreClasse } from "@/lib/api/ecole";
import { SEUIL_MOYENNE, syntheseClasse } from "@/lib/classe/synthese";

const format = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

function sur20(valeur: number | null): string {
  return valeur === null ? "—" : `${format.format(valeur)}/20`;
}

function StatTile({ label, valeur, detail }: { label: string; valeur: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      <dd className="mt-1.5 text-2xl font-bold text-slate-900">{valeur}</dd>
      {detail ? <dd className="mt-0.5 text-xs text-slate-500">{detail}</dd> : null}
    </div>
  );
}

/** Synthèse de la classe pour le professeur : moyennes et élèves à accompagner. */
export function ClassOverview({
  eleves,
  maquette,
  trimestres,
  notes,
  matieresConnues,
  onSaisir,
}: {
  eleves: EleveClasse[];
  maquette: MaquetteItem[];
  trimestres: TrimestreClasse[];
  notes: NoteOfficielle[];
  matieresConnues?: Map<string, string>;
  /** Ouvre l'onglet de saisie des notes. */
  onSaisir?: () => void;
}) {
  const [trimestreId, setTrimestreId] = useState("");
  const idPeriode = useId();
  const synthese = useMemo(
    () => syntheseClasse({ eleves, maquette, notes, matieresConnues, trimestreId }),
    [eleves, maquette, notes, matieresConnues, trimestreId],
  );
  const notesPeriode = useMemo(
    () => (trimestreId ? notes.filter((n) => n.trimestre_id === trimestreId) : notes),
    [notes, trimestreId],
  );
  const matieresNotees = synthese.matieres.filter((m) => m.moyenneClasse !== null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Vue d’ensemble</h2>
          <p className="text-xs text-slate-500">
            Calculée à partir des notes officielles ; la moyenne générale suit les coefficients du référentiel.
          </p>
        </div>
        <div className="grid gap-1">
          <label className="text-xs font-semibold text-slate-700" htmlFor={idPeriode}>
            Période
          </label>
          <select
            className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            id={idPeriode}
            onChange={(event) => setTrimestreId(event.target.value)}
            value={trimestreId}
          >
            <option value="">Toute l’année</option>
            {trimestres.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nom}
              </option>
            ))}
          </select>
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Moyenne de la classe" valeur={sur20(synthese.moyenneClasse)} />
        <StatTile
          detail={`moyenne générale sous ${SEUIL_MOYENNE}`}
          label="Élèves à accompagner"
          valeur={String(synthese.aAccompagner.length)}
        />
        <StatTile label="Notes saisies" valeur={String(synthese.nbNotes)} />
        <StatTile
          detail="sur la période"
          label="Élèves sans note"
          valeur={`${synthese.sansNote.length} / ${eleves.length}`}
        />
      </dl>

      {synthese.nbNotes === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <UsersRound className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-800">Pas encore de note sur cette période</p>
          <p className="mt-1 text-sm text-slate-500">
            Les moyennes et les élèves à accompagner apparaîtront ici dès la première note officielle.
          </p>
          {onSaisir ? (
            <button
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              onClick={onSaisir}
              type="button"
            >
              <PenLine className="h-4 w-4" aria-hidden="true" />
              Saisir une note officielle
            </button>
          ) : null}
        </div>
      ) : (
        <>
        <GraphesClasse eleves={eleves} maquette={maquette} notes={notesPeriode} syntheses={synthese.eleves} />
        <div className="grid gap-6 lg:grid-cols-5">
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card lg:col-span-3">
            <h3 className="text-sm font-semibold text-slate-900">Moyennes par matière</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Barre : moyenne de la classe sur 20 ; le trait pointillé marque {SEUIL_MOYENNE}.
            </p>
            <ul className="liste-jauges mt-4 space-y-4">
              {matieresNotees.map((matiere) => {
                const moyenne = matiere.moyenneClasse as number;
                const sousMoyenne = moyenne < SEUIL_MOYENNE;
                return (
                  <li className="jauge-ligne" key={matiere.matiereId}>
                    <p className="text-sm font-medium text-slate-900">
                      {matiere.nom}
                      <span className="ml-1.5 text-xs font-normal text-slate-500">coef. {format.format(matiere.coefficient)}</span>
                    </p>
                    <div
                      aria-hidden="true"
                      className="relative h-2 rounded-full bg-indigo-100"
                      title={`Moyenne ${sur20(moyenne)} · de ${sur20(matiere.min)} à ${sur20(matiere.max)}`}
                    >
                      <div
                        className="h-full rounded-full bg-indigo-600"
                        style={{ width: `${Math.min(Math.max(moyenne / 20, 0), 1) * 100}%` }}
                      />
                      <div className="absolute inset-y-[-3px] left-1/2 border-l-[1.5px] border-dashed border-slate-500" />
                    </div>
                    <div className="text-right text-sm">
                      <p className="font-semibold tabular-nums text-slate-900">{sur20(moyenne)}</p>
                      <p className="text-xs tabular-nums text-slate-500">
                        de {format.format(matiere.min as number)} à {format.format(matiere.max as number)}
                        {" · "}
                        {matiere.nbSousMoyenne}/{matiere.nbEleves} sous {SEUIL_MOYENNE}
                      </p>
                      {sousMoyenne ? (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-red-800">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          Sous la moyenne
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">Élèves à accompagner</h3>
            {synthese.aAccompagner.length === 0 ? (
              <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                Aucun élève n’est sous {SEUIL_MOYENNE} de moyenne générale sur cette période.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {synthese.aAccompagner.map((eleve) => (
                  <li className="flex items-start justify-between gap-3 py-2.5" key={eleve.eleveId}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{eleve.nom}</p>
                      {eleve.matiereFaible ? (
                        <p className="text-xs text-slate-500">
                          Point faible : {eleve.matiereFaible.nom} ({sur20(eleve.matiereFaible.moyenne)})
                        </p>
                      ) : null}
                    </div>
                    <p className="shrink-0 text-sm font-semibold tabular-nums text-red-800">
                      {sur20(eleve.moyenneGenerale)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {synthese.sansNote.length > 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                Sans note sur la période : {synthese.sansNote.map((e) => e.nom).join(", ")}.
              </p>
            ) : null}
          </section>

          <details className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card lg:col-span-5">
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">
              Toutes les moyennes ({synthese.eleves.length} élève{synthese.eleves.length > 1 ? "s" : ""} noté
              {synthese.eleves.length > 1 ? "s" : ""})
            </summary>
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[480px] text-left text-sm">
                <caption className="sr-only">Moyenne générale de chaque élève noté, de la plus faible à la plus haute</caption>
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold" scope="col">Élève</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold" scope="col">Moyenne générale</th>
                    <th className="px-3.5 py-2.5 font-semibold" scope="col">Matière la plus faible</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold" scope="col">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {synthese.eleves.map((eleve) => (
                    <tr key={eleve.eleveId}>
                      <th className="px-3.5 py-2.5 font-medium text-slate-900" scope="row">{eleve.nom}</th>
                      <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                        {sur20(eleve.moyenneGenerale)}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {eleve.matiereFaible ? `${eleve.matiereFaible.nom} (${sur20(eleve.matiereFaible.moyenne)})` : "—"}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-600">{eleve.nbNotes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
        </>
      )}
    </div>
  );
}
