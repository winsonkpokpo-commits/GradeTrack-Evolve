"use client";

import { useEffect, useState } from "react";

import {
  fetchEnfantsSuivis,
  fetchNotesEnfant,
  type EnfantSuivi,
  type NoteEnfant,
} from "@/lib/api/suivi";

const formatDate = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function ParentFollowup() {
  const [enfants, setEnfants] = useState<EnfantSuivi[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [notes, setNotes] = useState<NoteEnfant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
    if (!selectedId) {
      setNotes([]);
      return;
    }
    setLoading(true);
    setError(null);
    void fetchNotesEnfant(selectedId)
      .then(setNotes)
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : "Chargement impossible.");
      })
      .finally(() => setLoading(false));
  }, [selectedId]);

  const selected = enfants.find((enfant) => enfant.eleveId === selectedId);

  if (loading) {
    return <p className="text-sm text-slate-500" role="status">Chargement du suivi...</p>;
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
    <div className="space-y-5">
      <label className="block max-w-md text-sm font-medium text-slate-700">
        Élève suivi
        <select
          className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {enfants.map((enfant) => (
            <option key={enfant.eleveId} value={enfant.eleveId}>
              {[enfant.prenom, enfant.nom].filter(Boolean).join(" ") || "Élève"}
            </option>
          ))}
        </select>
      </label>

      {selected ? (
        <p className="text-sm text-slate-500">
          Accès en lecture seule · lien {selected.lien ?? "famille"}
        </p>
      ) : null}

      {notes.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Aucune note disponible pour cet élève.
        </section>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[620px] border-collapse text-left text-sm">
            <caption className="sr-only">Résultats scolaires consultés en lecture seule</caption>
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">Date</th>
                <th scope="col" className="px-4 py-3">Évaluation</th>
                <th scope="col" className="px-4 py-3">Coefficient</th>
                <th scope="col" className="px-4 py-3 text-right">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {notes.map((note) => (
                <tr key={note.id}>
                  <td className="px-4 py-3 text-slate-600">
                    {formatDate.format(new Date(`${note.dateEvaluation}T00:00:00`))}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {note.typeEvaluation}
                    {note.commentaire ? (
                      <span className="block text-xs font-normal text-slate-500">{note.commentaire}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{note.coefficient}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">{note.valeur}/20</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
