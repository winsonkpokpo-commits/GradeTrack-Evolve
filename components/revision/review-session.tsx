"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RotateCcw } from "lucide-react";

import { fetchRevisions, reviserFiche, type FicheAReviser, type ResultatRevision } from "@/lib/api/etude";

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

/**
 * Séance de révision : la fiche montre sa question, l'élève révèle la réponse
 * puis dit s'il savait. Une fiche « à revoir » revient en fin de séance.
 */
export function ReviewSession({ carnetId, onTerminee }: { carnetId?: string; onTerminee?: () => void }) {
  const [file, setFile] = useState<FicheAReviser[]>([]);
  const [total, setTotal] = useState(0);
  const [faites, setFaites] = useState(0);
  const [sues, setSues] = useState(0);
  const [reponseVisible, setReponseVisible] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      const revisions = await fetchRevisions(carnetId);
      setFile(revisions.fiches);
      setTotal(revisions.fiches.length);
      setFaites(0);
      setSues(0);
      setReponseVisible(false);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, [carnetId]);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function noter(resultat: ResultatRevision) {
    const [fiche, ...reste] = file;
    if (!fiche) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await reviserFiche(fiche.id, resultat);
      setFaites((n) => n + 1);
      if (resultat === "su") setSues((n) => n + 1);
      // Une fiche ratée reste à revoir aujourd'hui : elle repasse en fin de file.
      const suivantes = resultat === "rate" ? [...reste, fiche] : reste;
      setFile(suivantes);
      setReponseVisible(false);
      if (suivantes.length === 0) onTerminee?.();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  if (chargement) {
    return (
      <p className="text-sm font-medium text-slate-500" role="status">
        Chargement des fiches à réviser…
      </p>
    );
  }

  const fiche = file[0];

  return (
    <section aria-label="Séance de révision" className="space-y-4">
      {erreur ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {erreur}
        </p>
      ) : null}

      {!fiche ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center" role="status">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" aria-hidden="true" />
          <p className="mt-2 text-base font-semibold text-emerald-900">
            {total === 0 ? "Aucune fiche à réviser aujourd’hui." : "Séance terminée !"}
          </p>
          <p className="mt-1 text-sm text-emerald-800">
            {total === 0
              ? "Les fiches reviennent ici le jour où il faut les revoir."
              : `${sues} réponse${sues > 1 ? "s" : ""} sue${sues > 1 ? "s" : ""} sur ${faites} révision${faites > 1 ? "s" : ""}.`}
          </p>
          {total > 0 ? (
            <button
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 underline"
              onClick={() => void charger()}
              type="button"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Vérifier s’il en reste
            </button>
          ) : null}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>
              {carnetId ? null : (
                <Link className="hover:text-indigo-700 hover:underline" href={`/dashboard/carnets/${fiche.carnet_id}`}>
                  {fiche.carnet_titre}
                </Link>
              )}
            </span>
            <span role="status">
              {file.length} fiche{file.length > 1 ? "s" : ""} restante{file.length > 1 ? "s" : ""} · boîte {fiche.boite}/5
            </span>
          </div>
          <p className="mt-4 whitespace-pre-line text-lg font-semibold text-slate-900">{fiche.recto}</p>
          {reponseVisible ? (
            <>
              <div className="mt-4 whitespace-pre-line rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700" aria-label="Réponse">
                {fiche.verso}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  className="min-h-10 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  disabled={envoi}
                  onClick={() => void noter("su")}
                  type="button"
                >
                  Je savais
                </button>
                <button
                  className="min-h-10 rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
                  disabled={envoi}
                  onClick={() => void noter("rate")}
                  type="button"
                >
                  À revoir
                </button>
              </div>
            </>
          ) : (
            <button
              className="mt-4 min-h-10 rounded-xl bg-slate-950 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              onClick={() => setReponseVisible(true)}
              type="button"
            >
              Voir la réponse
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Encart du tableau de bord : nombre de fiches à réviser aujourd'hui. */
export function RevisionsDuJourCard() {
  const [nombre, setNombre] = useState<number | null>(null);

  useEffect(() => {
    let actif = true;
    fetchRevisions()
      .then((revisions) => {
        if (actif) setNombre(revisions.nombre);
      })
      // Encart facultatif : une erreur ne doit pas gêner le tableau de bord.
      .catch(() => {
        if (actif) setNombre(null);
      });
    return () => {
      actif = false;
    };
  }, []);

  if (!nombre) return null;
  return (
    <Link
      className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900 transition hover:bg-indigo-100"
      href="/dashboard/revisions"
    >
      <span>
        <strong>
          {nombre} fiche{nombre > 1 ? "s" : ""} à réviser aujourd’hui
        </strong>{" "}
        — quelques minutes suffisent.
      </span>
      <span className="font-semibold underline">Réviser</span>
    </Link>
  );
}
