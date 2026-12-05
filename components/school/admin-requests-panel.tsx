"use client";

import { useCallback, useEffect, useState } from "react";

import {
  deciderDemandeAdmin,
  fetchDemandesAdminAExaminer,
  type DemandeAdminAExaminer,
} from "@/lib/api/admin-onboarding";

export function AdminRequestsPanel() {
  const [demandes, setDemandes] = useState<DemandeAdminAExaminer[]>([]);
  const [chargement, setChargement] = useState(true);
  const [demandeActive, setDemandeActive] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const charger = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      setDemandes(await fetchDemandesAdminAExaminer());
    } catch (cause) {
      setErreur(
        cause instanceof Error ? cause.message : "Impossible de charger les demandes.",
      );
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function decider(demande: DemandeAdminAExaminer, approuver: boolean) {
    setDemandeActive(demande.id);
    setErreur(null);
    setMessage("");
    try {
      await deciderDemandeAdmin(demande.id, approuver);
      setMessage(
        approuver
          ? `La demande de ${demande.prenom} ${demande.nom} est approuvée.`
          : `La demande de ${demande.prenom} ${demande.nom} est refusée.`,
      );
      await charger();
    } catch (cause) {
      setErreur(
        cause instanceof Error ? cause.message : "Impossible de traiter la demande.",
      );
    } finally {
      setDemandeActive(null);
    }
  }

  return (
    <section aria-labelledby="admin-requests-title" className="space-y-4">
      <div>
        <h2 id="admin-requests-title" className="text-lg font-semibold text-slate-900">
          Demandes d’accès administrateur
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Seuls les administrateurs déjà associés à l’établissement peuvent
          approuver une nouvelle demande.
        </p>
      </div>
      {erreur ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erreur}</p> : null}
      {message ? <p role="status" className="text-sm text-emerald-700">{message}</p> : null}
      {chargement ? (
        <p className="text-sm text-slate-500">Chargement des demandes…</p>
      ) : demandes.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          Aucune demande en attente.
        </p>
      ) : (
        <ul className="space-y-3">
          {demandes.map((demande) => (
            <li key={demande.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="font-medium text-slate-900">
                {demande.prenom} {demande.nom}
              </p>
              <p className="text-sm text-slate-600">
                {demande.email} · {demande.etablissement_nom}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={demandeActive !== null}
                  onClick={() => void decider(demande, true)}
                  className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {demandeActive === demande.id ? "Traitement…" : "Approuver"}
                </button>
                <button
                  type="button"
                  disabled={demandeActive !== null}
                  onClick={() => void decider(demande, false)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60"
                >
                  Refuser
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
