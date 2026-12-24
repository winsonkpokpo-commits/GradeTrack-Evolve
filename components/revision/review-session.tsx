"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Layers, NotebookPen, RotateCcw } from "lucide-react";

import { boutonAction, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import { fetchRevisions, reviserFiche, type FicheAReviser, type ResultatRevision } from "@/lib/api/etude";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

/**
 * Séance de révision : la fiche montre sa question, l'élève révèle la réponse
 * puis dit s'il savait. Une fiche « à revoir » revient en fin de séance.
 */
export function ReviewSession({ carnetId, onTerminee }: { carnetId?: string; onTerminee?: () => void }) {
  const t = useT();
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
      setErreur(messageErreur(t, cause));
    } finally {
      setChargement(false);
    }
  }, [carnetId, t]);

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
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  if (chargement) {
    return (
      <p className="text-sm font-medium text-slate-700" role="status">
        {t("Chargement des fiches à réviser…")}
      </p>
    );
  }

  const fiche = file[0];

  return (
    <section aria-label={t("Séance de révision")} className="space-y-4">
      {erreur ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}

      {!fiche ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center" role="status">
          <CheckCircle2 className="mx-auto h-8 w-8 text-sauge-fonce" aria-hidden="true" />
          <p className="mt-2 font-titre text-2xl font-bold">
            {total === 0 ? t("Aucune fiche à réviser aujourd’hui.") : t("Séance terminée !")}
          </p>
          <p className="mt-1 text-slate-800">
            {total === 0
              ? t("Les fiches reviennent ici le jour où il faut les revoir.")
              : t("{0} réponse{1} sue{2} sur {3} révision{4}.", sues, sues > 1 ? "s" : "", sues > 1 ? "s" : "", faites, faites > 1 ? "s" : "")}
          </p>
          {total > 0 ? (
            <button
              className={`mt-3 ${boutonNeutre}`}
              onClick={() => void charger()}
              type="button"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("Vérifier s’il en reste")}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-lg font-bold" role="status">
              {t("{0} fiche{1} restante{2}", file.length, file.length > 1 ? "s" : "", file.length > 1 ? "s" : "")}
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
              <p className="mt-2 text-sm text-indigo-100">{t("Niveau {0} sur 5", fiche.boite)}</p>
            </div>
          </div>
          {reponseVisible ? (
            <>
              <div aria-label={t("Réponse")} className="whitespace-pre-line break-words rounded-3xl bg-sauge p-6 text-lg leading-8 sm:px-10" role="group">
                <TexteEnLigne texte={fiche.verso} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button className={`${boutonNeutre} min-h-14 !text-base`} disabled={envoi} onClick={() => void noter("rate")} type="button">
                  <RotateCcw aria-hidden="true" className="h-5 w-5" />
                  {t("À revoir")}
                </button>
                <button className={`${boutonPrincipal} min-h-14 !text-base`} disabled={envoi} onClick={() => void noter("su")} type="button">
                  <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
                  {t("Je savais")}
                </button>
              </div>
            </>
          ) : (
            <button className={`${boutonPrincipal} min-h-14 w-full !text-base`} onClick={() => setReponseVisible(true)} type="button">
              {t("Voir la réponse")}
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
  const t = useT();
  const [etat, setEtat] = useState<number | "chargement" | "erreur">("chargement");
  const [annonce, setAnnonce] = useState("");

  useEffect(() => {
    let actif = true;
    // Le texte arrive après la zone : sinon le lecteur d'écran ne l'annonce pas.
    const minuteur = setTimeout(() => {
      if (actif) setAnnonce(t("Chargement des révisions du jour…"));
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
  }, [t]);

  if (etat === "erreur") return null;

  const statut = (
    <p className="sr-only" role="status">
      {t(annonce)}</p>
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
          {aReviser ? t("{0} fiche{1} à réviser aujourd’hui", etat, etat > 1 ? "s" : "") : t("Rien à réviser aujourd’hui")}
        </strong>
        <span className="mt-1 block max-w-[40ch] text-pretty text-indigo-50">
          {aReviser
            ? t("Quelques minutes suffisent.")
            : t("Ajoutez un cours dans un carnet : les fiches se préparent toutes seules.")}
        </span>
        <span className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 font-bold text-indigo-900 transition-colors group-hover:bg-sauge">
          {aReviser ? <Layers aria-hidden="true" className="h-5 w-5" /> : <NotebookPen aria-hidden="true" className="h-5 w-5" />}
          {aReviser ? t("Réviser maintenant") : t("Ouvrir mes carnets")}
        </span>
      </Link>
    </div>
  );
}
