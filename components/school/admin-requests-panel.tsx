"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";

import {
  deciderDemandeAdmin,
  fetchDemandesAdminAExaminer,
  type DemandeAdminAExaminer,
} from "@/lib/api/admin-onboarding";
import { FONCTIONS, libelleFonction, type FonctionDirection } from "@/lib/ecole/direction";
import { useT } from "@/lib/langue/contexte";

export function AdminRequestsPanel({ onAccepte }: { onAccepte?: () => void }) {
  const t = useT();
  const [fonctions, setFonctions] = useState<Record<string, FonctionDirection>>({});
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
        cause instanceof Error
          ? cause.message
          : t("Impossible de charger les demandes."),
      );
    } finally {
      setChargement(false);
    }
  }, [t]);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function decider(demande: DemandeAdminAExaminer, approuver: boolean) {
    const fonction = fonctions[demande.id];
    if (approuver && !fonction) {
      setMessage("");
      setErreur(t("Choisissez d’abord la fonction de {0} {1}.", demande.prenom, demande.nom));
      document.getElementById(`fonction-demande-${demande.id}`)?.focus();
      return;
    }
    setDemandeActive(demande.id);
    setErreur(null);
    setMessage("");
    try {
      await deciderDemandeAdmin(demande.id, approuver, approuver ? fonction : null);
      setMessage(
        approuver
          ? t("La demande de {0} {1} est approuvée : {2}.", demande.prenom, demande.nom, t(libelleFonction(fonction)))
          : t("La demande de {0} {1} est refusée.", demande.prenom, demande.nom),
      );
      if (approuver) onAccepte?.();
      await charger();
    } catch (cause) {
      setErreur(
        cause instanceof Error
          ? cause.message
          : t("Impossible de traiter la demande."),
      );
    } finally {
      setDemandeActive(null);
    }
  }

  return (
    <section aria-labelledby="admin-requests-title" className="space-y-5">
      <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2
            id="admin-requests-title"
            className="text-2xl font-bold"
          >
            {t("Demandes d’accès à la direction")}
          </h2>
          <p className="text-xs text-slate-500">
            {t("Vérifiez l’identité de la personne, choisissez sa fonction, puis approuvez.")}
          </p>
        </div>
      </div>

      {erreur ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          {t(erreur)}</p>
      ) : null}
      {message ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800"
        >
          {t(message)}</p>
      ) : null}

      {chargement ? (
        <div className="space-y-2.5">
          <p className="text-sm text-slate-500">{t("Chargement des demandes…")}</p>
          <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : demandes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-sm text-slate-500">
          {t("Aucune demande en attente.")}
        </p>
      ) : (
        <ul className="space-y-3">
          {demandes.map((demande) => (
            <li
              key={demande.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
            >
              <div>
                <p className="font-semibold text-slate-900">
                  {demande.prenom} {demande.nom}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {demande.email} · {demande.etablissement_nom}
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label
                    htmlFor={`fonction-demande-${demande.id}`}
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    {t("Fonction")}{" "}
                    <span className="sr-only">
                      {t("de {0} {1}", demande.prenom, demande.nom)}
                    </span>
                  </label>
                  <select
                    id={`fonction-demande-${demande.id}`}
                    value={fonctions[demande.id] ?? ""}
                    onChange={(event) =>
                      setFonctions((f) => ({
                        ...f,
                        [demande.id]: event.target.value as FonctionDirection,
                      }))
                    }
                    className="min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
                  >
                    <option value="" disabled>
                      {t("Choisir…")}
                    </option>
                    {FONCTIONS.map((f) => (
                      <option key={f.valeur} value={f.valeur}>
                        {t(f.libelle)}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={demandeActive !== null}
                  onClick={() => void decider(demande, true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {demandeActive === demande.id ? t("Traitement…") : t("Approuver")}
                </button>
                <button
                  type="button"
                  disabled={demandeActive !== null}
                  onClick={() => void decider(demande, false)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("Refuser")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
