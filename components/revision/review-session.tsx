"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Layers, NotebookPen, RotateCcw } from "lucide-react";

import { boutonAction, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { TexteEnLigne } from "@/components/ui/texte-riche";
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
      <p className="text-sm font-medium text-slate-700" role="status">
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
          <CheckCircle2 className="mx-auto h-8 w-8 text-sauge-fonce" aria-hidden="true" />
          <p className="mt-2 font-titre text-2xl font-bold">
            {total === 0 ? "Aucune fiche à réviser aujourd’hui." : "Séance terminée !"}
          </p>
          <p className="mt-1 text-slate-800">
            {total === 0
              ? "Les fiches reviennent ici le jour où il faut les revoir."
              : `${sues} réponse${sues > 1 ? "s" : ""} sue${sues > 1 ? "s" : ""} sur ${faites} révision${faites > 1 ? "s" : ""}.`}
          </p>
          {total > 0 ? (
            <button
              className={`mt-3 ${boutonNeutre}`}
              onClick={() => void charger()}
              type="button"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Vérifier s’il en reste
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-lg font-bold" role="status">
              {file.length} fiche{file.length > 1 ? "s" : ""} restante{file.length > 1 ? "s" : ""}
            </p>
            {carnetId ? null : (
              <Link className={boutonAction} href={`/dashboard/carnets/${fiche.carnet_id}`}>
                <NotebookPen aria-hidden="true" className="h-4 w-4" />
                {fiche.carnet_titre}
              </Link>
            )}
          </div>
          <div className="grid min-h-64 content-between gap-8 rounded-3xl bg-indigo-900 p-6 text-white sm:p-10">
            <p className="whitespace-pre-line break-words font-titre text-2xl font-bold sm:text-4xl"><TexteEnLigne texte={fiche.recto} /></p>
            <div>
              {/* Plus la fiche est sue, plus elle monte et plus elle revient tard. */}
              <div aria-hidden="true" className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <span className={`h-2 w-8 rounded-full ${n <= fiche.boite ? "bg-sauge-clair" : "bg-indigo-700"}`} key={n} />
                ))}
              </div>
              <p className="mt-2 text-sm text-indigo-100">Niveau {fiche.boite} sur 5</p>
            </div>
          </div>
          {reponseVisible ? (
            <>
              <div aria-label="Réponse" className="whitespace-pre-line break-words rounded-3xl bg-sauge p-6 text-lg leading-8 sm:px-10" role="group">
                <TexteEnLigne texte={fiche.verso} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button className={`${boutonNeutre} min-h-14 !text-base`} disabled={envoi} onClick={() => void noter("rate")} type="button">
                  <RotateCcw aria-hidden="true" className="h-5 w-5" />
                  À revoir
                </button>
                <button className={`${boutonPrincipal} min-h-14 !text-base`} disabled={envoi} onClick={() => void noter("su")} type="button">
                  <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
                  Je savais
                </button>
              </div>
            </>
          ) : (
            <button className={`${boutonPrincipal} min-h-14 w-full !text-base`} onClick={() => setReponseVisible(true)} type="button">
              Voir la réponse
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Encart « Aujourd'hui » du tableau de bord. Toujours visible : un squelette
 * réserve sa place pendant le chargement, puis il annonce les fiches dues ou
 * invite à ajouter un cours. En cas d'erreur, il s'efface sans gêner la page.
 */
export function RevisionsDuJourCard() {
  const [etat, setEtat] = useState<number | "chargement" | "erreur">("chargement");
  const [annonce, setAnnonce] = useState("");

  useEffect(() => {
    let actif = true;
    // Le texte arrive après la zone : sinon le lecteur d'écran ne l'annonce pas.
    const minuteur = setTimeout(() => {
      if (actif) setAnnonce("Chargement des révisions du jour…");
    }, 100);
    fetchRevisions()
      .then((revisions) => {
        if (actif) setEtat(revisions.nombre);
      })
      .catch(() => {
        if (actif) setEtat("erreur");
      })
      .finally(() => {
        clearTimeout(minuteur);
        if (actif) setAnnonce("");
      });
    return () => {
      actif = false;
      clearTimeout(minuteur);
    };
  }, []);

  if (etat === "erreur") return null;

  const statut = (
    <p className="sr-only" role="status">
      {annonce}
    </p>
  );

  if (etat === "chargement") {
    return (
      <div>
        {statut}
        <div aria-busy="true" aria-hidden="true" className="mt-3 space-y-5 motion-safe:animate-pulse" inert>
          <span className="block h-7 w-64 max-w-full rounded-lg bg-white/25" />
          <span className="block h-12 w-48 rounded-xl bg-white/25" />
        </div>
      </div>
    );
  }

  const aReviser = etat > 0;
  return (
    <div>
      {statut}
      <Link className="group mt-3 block rounded-xl" href={aReviser ? "/dashboard/revisions" : "/dashboard/carnets"}>
        <strong className="block text-xl font-bold leading-snug">
          {aReviser ? `${etat} fiche${etat > 1 ? "s" : ""} à réviser aujourd’hui` : "Rien à réviser aujourd’hui"}
        </strong>
        <span className="mt-1 block max-w-[40ch] text-pretty text-indigo-50">
          {aReviser
            ? "Quelques minutes suffisent."
            : "Ajoutez un cours dans un carnet : les fiches se préparent toutes seules."}
        </span>
        <span className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 font-bold text-indigo-900 transition-colors group-hover:bg-sauge">
          {aReviser ? <Layers aria-hidden="true" className="h-5 w-5" /> : <NotebookPen aria-hidden="true" className="h-5 w-5" />}
          {aReviser ? "Réviser maintenant" : "Ouvrir mes carnets"}
        </span>
      </Link>
    </div>
  );
}
