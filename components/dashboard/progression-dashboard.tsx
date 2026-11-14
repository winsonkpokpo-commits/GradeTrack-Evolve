"use client";

import { useEffect, useMemo, useState } from "react";

import { fetchMatieres, fetchNotes, type MatiereOption, type NoteDetail } from "@/lib/api/notes";

type DashboardData = { matieres: MatiereOption[]; notes: NoteDetail[] };

function moyennePonderee(notes: NoteDetail[]): number | null {
  const coefficientTotal = notes.reduce((total, note) => total + note.coefficient, 0);
  if (coefficientTotal <= 0) return null;
  return notes.reduce((total, note) => total + note.valeur * note.coefficient, 0) / coefficientTotal;
}

const nombreFr = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const dateFr = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" });

export function ProgressionDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    Promise.all([fetchMatieres(), fetchNotes()])
      .then(([matieres, notes]) => {
        if (actif) setData({ matieres, notes });
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(cause instanceof Error ? cause.message : "Le chargement des notes a échoué.");
      });
    return () => { actif = false; };
  }, []);

  const progression = useMemo(() => {
    if (!data) return [];
    return [...data.notes].sort((a, b) => a.dateEvaluation.localeCompare(b.dateEvaluation));
  }, [data]);

  if (erreur) {
    return (
      <section role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6">
        <h2 className="font-semibold text-red-900">Progression indisponible</h2>
        <p className="mt-2 text-sm text-red-800">{erreur}</p>
        <a className="mt-4 inline-block font-medium text-red-900 underline" href="/dashboard/notes">Accéder à mes notes</a>
      </section>
    );
  }

  if (!data) return <p role="status" className="text-sm text-slate-600">Chargement de vos résultats…</p>;

  if (data.notes.length === 0) {
    return (
      <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-6 sm:p-8">
        <h2 className="text-lg font-semibold text-indigo-950">Commencez votre suivi</h2>
        <p className="mt-2 max-w-2xl text-sm text-indigo-900">Vos moyennes et votre évolution apparaîtront ici après l’ajout de vos premières notes.</p>
        <a href="/dashboard/notes" className="mt-5 inline-flex rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700">Saisir une note</a>
      </section>
    );
  }

  const moyenneGenerale = moyennePonderee(data.notes);
  const matieresAvecNotes = data.matieres.flatMap((matiere) => {
    const notes = data.notes.filter((note) => note.matiereId === matiere.id);
    return notes.length ? [{ matiere, notes, moyenne: moyennePonderee(notes) }] : [];
  });
  const points = progression.map((note, index) => {
    const x = progression.length === 1 ? 300 : 24 + (index * 552) / (progression.length - 1);
    const y = 188 - (Math.max(0, Math.min(20, note.valeur)) / 20) * 164;
    return `${x},${y}`;
  }).join(" ");

  return (
    <div className="space-y-8">
      <section aria-label="Résumé des résultats" className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-600">Moyenne générale pondérée</p>
          <p className="mt-2 text-3xl font-semibold text-indigo-800">{moyenneGenerale === null ? "—" : `${nombreFr.format(moyenneGenerale)} / 20`}</p>
          <p className="mt-1 text-xs text-slate-500">Calculée avec les coefficients de {data.notes.length} note{data.notes.length > 1 ? "s" : ""}.</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-600">Matières suivies</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900">{matieresAvecNotes.length}</p>
          <p className="mt-1 text-xs text-slate-500">{data.notes.length} résultat{data.notes.length > 1 ? "s" : ""} enregistré{data.notes.length > 1 ? "s" : ""}.</p>
        </article>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">Évolution des notes</h2>
        {progression.length < 2 ? (
          <p className="mt-3 text-sm text-slate-600">Ajoutez une autre note pour afficher votre évolution.</p>
        ) : (
          <>
            <svg role="img" aria-label="Évolution chronologique des notes sur 20" viewBox="0 0 600 220" className="mt-4 h-56 w-full" preserveAspectRatio="none">
              <title>Évolution chronologique des notes sur 20</title>
              {[0, 5, 10, 15, 20].map((valeur) => {
                const y = 188 - (valeur / 20) * 164;
                return <g key={valeur}><line x1="24" x2="576" y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" /><text x="4" y={y + 4} fill="#64748b" fontSize="11">{valeur}</text></g>;
              })}
              <polyline points={points} fill="none" stroke="#4338ca" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              {progression.map((note, index) => {
                const x = progression.length === 1 ? 300 : 24 + (index * 552) / (progression.length - 1);
                const y = 188 - (Math.max(0, Math.min(20, note.valeur)) / 20) * 164;
                return <circle key={note.id} cx={x} cy={y} r="4" fill="#4338ca"><title>{`${dateFr.format(new Date(`${note.dateEvaluation}T12:00:00`))} : ${nombreFr.format(note.valeur)} sur 20`}</title></circle>;
              })}
            </svg>
            <p className="text-xs text-slate-500">Notes classées par date d’évaluation ; la moyenne et le graphique reposent uniquement sur vos résultats enregistrés.</p>
          </>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-slate-900">Moyennes par matière</h2><p className="text-sm text-slate-600">Moyennes pondérées par coefficient.</p></div>
          <a href="/dashboard/notes" className="text-sm font-semibold text-indigo-700 underline hover:text-indigo-900">Voir et saisir mes notes</a>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {matieresAvecNotes.map(({ matiere, notes, moyenne }) => (
            <li key={matiere.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3"><h3 className="font-medium text-slate-900">{matiere.nom}</h3><span className="font-semibold text-indigo-800">{moyenne === null ? "—" : `${nombreFr.format(moyenne)} / 20`}</span></div>
              <p className="mt-1 text-xs text-slate-500">{notes.length} note{notes.length > 1 ? "s" : ""}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
