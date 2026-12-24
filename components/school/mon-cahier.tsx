"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlarmClock, Check, CheckCircle2, PartyPopper, Undo2 } from "lucide-react";

import { ApercuLien } from "@/components/ui/apercu-lien";
import { boutonAction, petitNeutre } from "@/components/ui/boutons";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { cocherTravail, fetchMonCahier, type DocumentFamille, type MonCahier as Donnees, type Travail } from "@/lib/api/cahier";
import { jourLong } from "@/lib/classe/appel";
import { ajouterAuCarnet, contenuCours, echeance, parEcheance, travauxUtiles } from "@/lib/classe/cahier";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const carte = "rounded-3xl bg-indigo-50 p-5 sm:p-7";
const resume = "min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900";
const bouton =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/**
 * Travail à faire, et avec `complet` les séances et documents. Rien tant que les professeurs
 * n'ont rien écrit. Ce que l'élève coche quitte la liste ; son parent lit seulement.
 */
export function MonCahier({ eleveId, complet = false }: { eleveId?: string; complet?: boolean }) {
  const t = useT();
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  // Le travail qui quitte la liste, puis le dernier fait, à annuler d'un geste.
  const [sortant, setSortant] = useState<string | null>(null);
  const [dernier, setDernier] = useState<Travail | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let actif = true;
    fetchMonCahier(eleveId)
      .then((lu) => actif && setDonnees(lu))
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, [eleveId]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        {t("Le travail à faire n’a pas pu être chargé. Actualisez la page dans un instant.")}
      </p>
    );
  }
  if (!donnees) return null;
  const travaux = travauxUtiles(donnees.travaux);
  const suite = complet && (donnees.seances.length > 0 || donnees.documents.length > 0);
  if (travaux.length === 0 && !suite) return null;

  const marquer = (id: string, fait: boolean) =>
    setDonnees((d) => d && { ...d, travaux: d.travaux.map((t) => (t.id === id ? { ...t, fait } : t)) });

  async function cocher(travail: Travail) {
    const fait = !travail.fait;
    setRefus(null);
    setDernier(null);
    const envoi = cocherTravail(travail.id, fait);
    try {
      if (fait) {
        setSortant(travail.id);
        // Le temps de voir la coche se remplir et la carte partir.
        await Promise.all([envoi, new Promise((suite) => setTimeout(suite, 450))]);
        setDernier(travail);
      } else {
        await envoi;
      }
      marquer(travail.id, fait);
      // Le bouton pressé disparaît : le clavier et le lecteur d'écran restent ici.
      titre.current?.focus();
    } catch (cause) {
      setRefus(message(t, cause));
    } finally {
      setSortant(null);
    }
  }

  const aFaire = travaux.filter((t) => !t.fait);
  const faits = travaux.filter((t) => t.fait);

  return (
    <section className={carte}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="text-2xl font-bold focus:outline-none" ref={titre} tabIndex={-1}>
          {t("Travail à faire")}
        </h2>
        {aFaire.length ? (
          <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-indigo-900">
            {t("{0} à faire", aFaire.length)}
          </span>
        ) : null}
      </div>
      <div role="status">
        {dernier ? (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-medium text-slate-900">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-emerald-700" />
              {t("{0} : c’est fait !", t(dernier.matiere))}
            </span>
            <button className={petitNeutre} onClick={() => void cocher({ ...dernier, fait: true })} type="button">
              <Undo2 aria-hidden="true" className="h-4 w-4" />
              {t("Annuler")}
            </button>
          </p>
        ) : null}
      </div>
      {refus ? (
        <p className="mt-2 text-sm font-medium text-rose-800" role="alert">
          {t(refus)}</p>
      ) : null}
      {aFaire.length ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {parEcheance(aFaire).map((g) => (
            <div key={g.cle}>
              <EnTeteJour cle={g.cle} />
              <ul className="mt-2 space-y-2">
                {g.travaux.map((t) => (
                  <li className="travail" data-sortant={sortant === t.id || undefined} key={t.id}>
                    <Carte coche={sortant === t.id} onCocher={eleveId ? undefined : () => void cocher(t)} travail={t} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 flex items-center gap-2 text-sm text-slate-700">
          <PartyPopper aria-hidden="true" className="h-5 w-5 text-emerald-700" />
          {faits.length ? t("Tout est fait, bravo !") : t("Rien à rendre pour l’instant.")}
        </p>
      )}
      {faits.length ? (
        <details className="mt-3">
          <summary className={resume}>{t("Déjà fait ({0})", faits.length)}</summary>
          <ul className="grid gap-2 sm:grid-cols-2">
            {faits.map((travail) => (
              <li className="flex items-center gap-3 rounded-2xl bg-white p-3 text-sm" key={travail.id}>
                <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-700" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">{t(travail.matiere)}</span>
                  <span className="block break-words text-slate-700">{travail.travail}</span>
                </span>
                {eleveId ? null : (
                  <button
                    aria-label={t("Remettre à faire : {0}, {1}", t(travail.matiere), travail.travail)}
                    className={petitNeutre}
                    onClick={() => void cocher(travail)}
                    type="button"
                  >
                    {t("Remettre")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {complet && donnees.documents.length ? (
        <details className="mt-3">
          <summary className={resume}>{t("Documents des professeurs ({0})", donnees.documents.length)}</summary>
          <ul className="grid gap-3 sm:grid-cols-2">
            {donnees.documents.map((d) => (
              <LigneDocument document={d} key={d.id} pourEleve={!eleveId} />
            ))}
          </ul>
        </details>
      ) : null}
      {complet && donnees.seances.length ? (
        <details>
          <summary className={resume}>{t("Ce qui a été fait en classe ({0})", donnees.seances.length)}</summary>
          <ul className="space-y-3">
            {donnees.seances.map((s) => (
              <li className="flex gap-3 text-sm" key={s.id}>
                <PastilleMatiere nom={s.matiere} />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {t(s.matiere)}, {jourLong(s.jour, t)}</p>
                  <p className="whitespace-pre-line break-words text-slate-700">{s.contenu}</p>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

/** Feuille de calendrier et mot simple : « Demain ». */
function EnTeteJour({ cle }: { cle: string }) {
  const t = useT();
  if (cle === "retard") {
    return (
      <h3 className="flex items-center gap-3 text-sm font-semibold text-red-800">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-red-800 text-white">
          <AlarmClock aria-hidden="true" className="h-6 w-6" />
        </span>
        {t("En retard")}
      </h3>
    );
  }
  const date = new Date(`${cle}T12:00:00`);
  const mot = echeance(cle, undefined, t).replace(/^pour /, "");
  return (
    <h3 className="flex items-center gap-3 text-sm font-semibold text-slate-900">
      <span aria-hidden="true" className="w-12 overflow-hidden rounded-xl border border-indigo-900 bg-white text-center">
        <span className="block bg-indigo-900 text-xs leading-4 text-white">
          {date.toLocaleDateString(t.locale, { month: "short" })}
        </span>
        <span className="block text-lg leading-7">{date.getDate()}</span>
      </span>
      <span className="first-letter:uppercase">{mot}</span>
    </h3>
  );
}

function Carte({ travail, coche, onCocher }: { travail: Travail; coche: boolean; onCocher?: () => void }) {
  const t = useT();
  return (
    <div className={"flex items-center gap-3 rounded-2xl bg-white p-3"}>
      <PastilleMatiere nom={travail.matiere} />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold text-slate-900">{t(travail.matiere)}</span>
        <span className="block whitespace-pre-line break-words text-slate-800">{travail.travail}</span>
      </span>
      {onCocher ? (
        <button
          aria-label={t("C’est fait : {0}, {1}", t(travail.matiere), travail.travail)}
          className="group -m-1 grid h-11 w-11 shrink-0 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
          disabled={coche}
          onClick={onCocher}
          type="button"
        >
          <span
            className={`grid h-7 w-7 place-items-center rounded-full border-2 transition-colors ${
              coche
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-slate-500 bg-white text-transparent group-hover:border-emerald-700 group-hover:text-emerald-700"
            }`}
          >
            <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />
          </span>
        </button>
      ) : null}
    </div>
  );
}

function LigneDocument({ document, pourEleve }: { document: DocumentFamille; pourEleve: boolean }) {
  const t = useT();
  const [etat, setEtat] = useState<"envoi" | { carnetId: string } | { erreur: string } | null>(null);
  const dejaAjoute = document.cours?.carnet_id ?? null;
  const carnetId = etat && typeof etat === "object" && "carnetId" in etat ? etat.carnetId : dejaAjoute;

  async function ajouter() {
    setEtat("envoi");
    try {
      setEtat({ carnetId: await ajouterAuCarnet(document) });
    } catch (cause) {
      setEtat({ erreur: message(t, cause) });
    }
  }

  return (
    <li className="space-y-2 rounded-2xl bg-white p-3 text-sm">
      <div className="flex items-center gap-3">
        <PastilleMatiere nom={document.matiere} />
        <p className="min-w-0 break-words">
          {document.url ? null : <span className="block font-semibold text-slate-900">{document.titre}</span>}
          <span className="text-slate-700">
            {t(document.matiere)}{document.cours ? ` : ${contenuCours(document, t)}` : ""}</span>
        </p>
      </div>
      {document.url ? (
        <ApercuLien matiere={document.matiere} titre={document.titre} url={document.url} />
      ) : (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-slate-900">{t("Lire le texte")}</summary>
          <p className="whitespace-pre-line break-words text-slate-700">{document.contenu}</p>
        </details>
      )}
      {!pourEleve ? null : carnetId ? (
        <p role="status">
          {dejaAjoute ? null : t("Ajouté. ")}
          <Link className={boutonAction} href={`/dashboard/carnets/${carnetId}`}>
            {t("Ouvrir le carnet de {0}", t(document.matiere))}
          </Link>
        </p>
      ) : (
        <button
          aria-label={t("Ajouter à mon carnet : {0}", document.titre)}
          className={bouton}
          disabled={etat === "envoi"}
          onClick={() => void ajouter()}
          type="button"
        >
          {etat === "envoi" ? t("Ajout…") : t("Ajouter à mon carnet")}
        </button>
      )}
      {etat && typeof etat === "object" && "erreur" in etat ? (
        <p className="font-medium text-rose-800" role="alert">
          {t(etat.erreur)}</p>
      ) : null}
    </li>
  );
}
