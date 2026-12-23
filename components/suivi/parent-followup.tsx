"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { AlertTriangle, Minus, TrendingDown, TrendingUp } from "lucide-react";

import { MesAbsences } from "@/components/school/mes-absences";
import { MesBulletins } from "@/components/school/mes-bulletins";
import { MesQuiz } from "@/components/school/mes-quiz";
import { MonCahier } from "@/components/school/mon-cahier";
import {
  fetchEnfantsSuivis,
  fetchNotesEnfant,
  type EnfantSuivi,
  type NoteEnfant,
} from "@/lib/api/suivi";
import { nomMatiere, resumeSuivi, SEUIL_MOYENNE } from "@/lib/suivi/resume";

const formatDate = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const format = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const formatEcart = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "always" });

function dateCourte(date: string): string {
  return formatDate.format(new Date(`${date.slice(0, 10)}T00:00:00`));
}

function nomEnfant(enfant: EnfantSuivi): string {
  return [enfant.prenom, enfant.nom].filter(Boolean).join(" ") || "Élève";
}

function Tendance({ ecart }: { ecart: number | null }) {
  if (ecart === null) {
    return (
      <>
        <dd className="mt-1.5 text-2xl font-bold text-slate-900">—</dd>
        <dd className="mt-0.5 text-xs text-slate-500">à partir de 4 notes</dd>
      </>
    );
  }
  const stable = Math.abs(ecart) < 0.25;
  const hausse = ecart > 0;
  const Icone = stable ? Minus : hausse ? TrendingUp : TrendingDown;
  return (
    <>
      <dd
        className={`mt-1.5 flex items-center gap-1.5 text-2xl font-bold ${
          stable ? "text-slate-900" : hausse ? "text-emerald-700" : "text-red-800"
        }`}
      >
        <Icone className="h-5 w-5" aria-hidden="true" />
        {stable ? "Stable" : hausse ? "En hausse" : "En baisse"}
      </dd>
      <dd className="mt-0.5 text-xs text-slate-500">
        {formatEcart.format(ecart)} point{Math.abs(ecart) >= 2 ? "s" : ""} par rapport aux premières notes
      </dd>
    </>
  );
}

function Tuile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      {children}
    </div>
  );
}

export function ParentFollowup() {
  const [enfants, setEnfants] = useState<EnfantSuivi[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [notes, setNotes] = useState<NoteEnfant[]>([]);
  // Élève dont les notes affichées ont été chargées : évite d'afficher « aucune note »
  // pendant le chargement ou les notes d'un autre enfant.
  const [notesDe, setNotesDe] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const idSelection = useId();

  useEffect(() => {
    void fetchEnfantsSuivis()
      .then((lignes) => {
        setEnfants(lignes);
        if (lignes[0]) setSelectedId(lignes[0].eleveId);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : "Chargement impossible.");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let actuel = true;
    setError(null);
    void fetchNotesEnfant(selectedId)
      .then((lignes) => {
        if (!actuel) return;
        setNotes(lignes);
        setNotesDe(selectedId);
      })
      .catch((cause) => {
        if (actuel) setError(cause instanceof Error ? cause.message : "Chargement impossible.");
      });
    return () => {
      actuel = false;
    };
  }, [selectedId]);

  const selected = enfants.find((enfant) => enfant.eleveId === selectedId);
  const resume = useMemo(() => resumeSuivi(notes), [notes]);

  if (loading) {
    return <p className="text-sm text-slate-500" role="status">Chargement du suivi…</p>;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
        {error}
      </div>
    );
  }

  if (enfants.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">Aucun enfant lié</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Le suivi apparaît uniquement après consentement explicite du lien.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Suivi de</p>
          <h2 className="mt-0.5 text-xl font-bold text-slate-900">{selected ? nomEnfant(selected) : "Élève"}</h2>
          {selected ? (
            <p className="mt-1 text-xs text-slate-500">
              Lecture seule · lien {selected.lien ?? "famille"}
              {selected.consentiLe ? ` · accepté le ${dateCourte(selected.consentiLe)}` : ""}
            </p>
          ) : null}
        </div>
        {enfants.length > 1 ? (
          <div className="grid gap-1">
            <label className="text-xs font-semibold text-slate-700" htmlFor={idSelection}>
              Élève suivi
            </label>
            <select
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              id={idSelection}
              onChange={(event) => setSelectedId(event.target.value)}
              value={selectedId}
            >
              {enfants.map((enfant) => (
                <option key={enfant.eleveId} value={enfant.eleveId}>
                  {nomEnfant(enfant)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <MonCahier complet eleveId={selectedId} key={`cahier-${selectedId}`} />
      <MesQuiz eleveId={selectedId} key={`quiz-${selectedId}`} />
      <MesBulletins eleveId={selectedId} key={`bulletins-${selectedId}`} />
      <MesAbsences eleveId={selectedId} key={`absences-${selectedId}`} />

      {notesDe !== selectedId ? (
        <p className="text-sm text-slate-500" role="status">Chargement des notes…</p>
      ) : notes.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
          Aucune note pour l’instant. Les résultats apparaîtront ici dès la première note.
        </section>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tuile label="Moyenne générale">
              <dd className="mt-1.5 text-2xl font-bold text-slate-900">
                {resume.moyenneGenerale === null ? "—" : `${format.format(resume.moyenneGenerale)}/20`}
              </dd>
              <dd className="mt-0.5 text-xs text-slate-500">toutes matières, selon les coefficients des notes</dd>
            </Tuile>
            <Tuile label="Tendance">
              <Tendance ecart={resume.tendance} />
            </Tuile>
            <Tuile label="Dernière note">
              <dd className="mt-1.5 text-2xl font-bold text-slate-900">
                {resume.derniere ? `${format.format(resume.derniere.valeur)}/20` : "—"}
              </dd>
              {resume.derniere ? (
                <dd className="mt-0.5 text-xs text-slate-500">
                  {nomMatiere(resume.derniere)} · {dateCourte(resume.derniere.dateEvaluation)}
                </dd>
              ) : null}
            </Tuile>
            <Tuile label="Notes">
              <dd className="mt-1.5 text-2xl font-bold text-slate-900">{notes.length}</dd>
              <dd className="mt-0.5 text-xs text-slate-500">
                dans {resume.matieres.length} matière{resume.matieres.length > 1 ? "s" : ""}
              </dd>
            </Tuile>
          </dl>

          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
            <h3 className="text-sm font-semibold text-slate-900">Moyenne par matière</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Des plus fragiles aux plus solides. Le trait pointillé marque {SEUIL_MOYENNE}/20.
            </p>
            <ul className="liste-jauges mt-4 space-y-4">
              {resume.matieres.map((matiere) => (
                <li className="jauge-ligne" key={matiere.matiereId}>
                  <p className="text-sm font-medium text-slate-900">{matiere.nom}</p>
                  <div aria-hidden="true" className="relative h-2 rounded-full bg-indigo-100">
                    <div
                      className="h-full rounded-full bg-indigo-600"
                      style={{ width: `${Math.min(Math.max(matiere.moyenne / 20, 0), 1) * 100}%` }}
                    />
                    <div className="absolute inset-y-[-3px] left-1/2 border-l-[1.5px] border-dashed border-slate-500" />
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-semibold tabular-nums text-slate-900">{format.format(matiere.moyenne)}/20</p>
                    <p className="text-xs text-slate-500">
                      {matiere.nbNotes} note{matiere.nbNotes > 1 ? "s" : ""} · dernière{" "}
                      {format.format(matiere.derniere.valeur)}/20 le {dateCourte(matiere.derniere.dateEvaluation)}
                    </p>
                    {matiere.moyenne < SEUIL_MOYENNE ? (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-red-800">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Sous la moyenne
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <caption className="px-4 pt-4 text-left text-sm font-semibold text-slate-900">Toutes les notes</caption>
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Date</th>
                  <th scope="col" className="px-4 py-3">Matière</th>
                  <th scope="col" className="px-4 py-3">Évaluation</th>
                  <th scope="col" className="px-4 py-3 text-right">Coef.</th>
                  <th scope="col" className="px-4 py-3 text-right">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notes.map((note) => (
                  <tr key={note.id}>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{dateCourte(note.dateEvaluation)}</td>
                    <th scope="row" className="px-4 py-3 font-medium text-slate-900">
                      {nomMatiere(note)}
                      {note.trimestreNom ? (
                        <span className="block text-xs font-normal text-slate-500">{note.trimestreNom}</span>
                      ) : null}
                    </th>
                    <td className="px-4 py-3 capitalize text-slate-700">
                      {note.typeEvaluation}
                      {note.commentaire ? (
                        <span className="block text-xs normal-case text-slate-500">{note.commentaire}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">{note.coefficient}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {format.format(note.valeur)}/20
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
