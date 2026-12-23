"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlarmClock, Check, CheckCircle2, PartyPopper, Undo2 } from "lucide-react";

import { boutonAction, petitNeutre } from "@/components/ui/boutons";
import { PastilleMatiere, styleMatiere } from "@/components/school/pastille-matiere";
import { cocherTravail, fetchMonCahier, type DocumentFamille, type MonCahier as Donnees, type Travail } from "@/lib/api/cahier";
import { jourLong } from "@/lib/classe/appel";
import { ajouterAuCarnet, echeance, parEcheance, travauxUtiles } from "@/lib/classe/cahier";

const carte = "rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card";
const resume = "min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900";
const bouton =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";

const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.";

/**
 * Travail à faire, et avec `complet` les séances et documents. Rien tant que les professeurs
 * n'ont rien écrit. Ce que l'élève coche quitte la liste ; son parent lit seulement.
 */
export function MonCahier({ eleveId, complet = false }: { eleveId?: string; complet?: boolean }) {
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
        Le travail à faire n’a pas pu être chargé. Actualisez la page dans un instant.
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
      setRefus(message(cause));
    } finally {
      setSortant(null);
    }
  }

  const aFaire = travaux.filter((t) => !t.fait);
  const faits = travaux.filter((t) => t.fait);

  return (
    <section className={carte}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="text-lg font-semibold text-slate-900 focus:outline-none" ref={titre} tabIndex={-1}>
          Travail à faire
        </h2>
        {aFaire.length ? (
          <span className="rounded-full bg-indigo-100 px-3 py-1 text-sm font-semibold text-indigo-900">
            {aFaire.length} à faire
          </span>
        ) : null}
      </div>
      <div role="status">
        {dernier ? (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-medium text-slate-900">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-emerald-700" />
              {dernier.matiere} : c’est fait !
            </span>
            <button className={petitNeutre} onClick={() => void cocher({ ...dernier, fait: true })} type="button">
              <Undo2 aria-hidden="true" className="h-4 w-4" />
              Annuler
            </button>
          </p>
        ) : null}
      </div>
      {refus ? (
        <p className="mt-2 text-sm font-medium text-rose-800" role="alert">
          {refus}
        </p>
      ) : null}
      {aFaire.length ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
          {faits.length ? "Tout est fait, bravo !" : "Rien à rendre pour l’instant."}
        </p>
      )}
      {faits.length ? (
        <details className="mt-3">
          <summary className={resume}>Déjà fait ({faits.length})</summary>
          <ul className="grid gap-2 sm:grid-cols-2">
            {faits.map((t) => (
              <li className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={t.id}>
                <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-700" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">{t.matiere}</span>
                  <span className="block break-words text-slate-700">{t.travail}</span>
                </span>
                {eleveId ? null : (
                  <button
                    aria-label={`Remettre à faire : ${t.matiere}, ${t.travail}`}
                    className={petitNeutre}
                    onClick={() => void cocher(t)}
                    type="button"
                  >
                    Remettre
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {complet && donnees.documents.length ? (
        <details className="mt-3">
          <summary className={resume}>Documents des professeurs ({donnees.documents.length})</summary>
          <ul className="grid gap-3 sm:grid-cols-2">
            {donnees.documents.map((d) => (
              <LigneDocument document={d} key={d.id} pourEleve={!eleveId} />
            ))}
          </ul>
        </details>
      ) : null}
      {complet && donnees.seances.length ? (
        <details>
          <summary className={resume}>Ce qui a été fait en classe ({donnees.seances.length})</summary>
          <ul className="space-y-3">
            {donnees.seances.map((s) => (
              <li className="flex gap-3 text-sm" key={s.id}>
                <PastilleMatiere nom={s.matiere} />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {s.matiere}, {jourLong(s.jour)}
                  </p>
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
  if (cle === "retard") {
    return (
      <h3 className="flex items-center gap-3 text-sm font-semibold text-red-800">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-red-800 text-white">
          <AlarmClock aria-hidden="true" className="h-6 w-6" />
        </span>
        En retard
      </h3>
    );
  }
  const date = new Date(`${cle}T12:00:00`);
  const mot = echeance(cle).replace(/^pour /, "");
  return (
    <h3 className="flex items-center gap-3 text-sm font-semibold text-slate-900">
      <span aria-hidden="true" className="w-12 overflow-hidden rounded-xl border border-slate-300 text-center">
        <span className="block bg-slate-950 text-xs leading-4 text-white">
          {date.toLocaleDateString("fr-FR", { month: "short" })}
        </span>
        <span className="block text-lg leading-7">{date.getDate()}</span>
      </span>
      <span className="first-letter:uppercase">{mot}</span>
    </h3>
  );
}

function Carte({ travail: t, coche, onCocher }: { travail: Travail; coche: boolean; onCocher?: () => void }) {
  return (
    <div className={`flex items-center gap-3 rounded-xl border-l-4 p-3 ${styleMatiere(t.matiere).doux}`}>
      <PastilleMatiere nom={t.matiere} />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold text-slate-900">{t.matiere}</span>
        <span className="block whitespace-pre-line break-words text-slate-800">{t.travail}</span>
      </span>
      {onCocher ? (
        <button
          aria-label={`C’est fait : ${t.matiere}, ${t.travail}`}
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
  const [etat, setEtat] = useState<"envoi" | { carnetId: string } | { erreur: string } | null>(null);
  const carnetId = etat && typeof etat === "object" && "carnetId" in etat ? etat.carnetId : null;

  async function ajouter() {
    setEtat("envoi");
    try {
      setEtat({ carnetId: await ajouterAuCarnet(document) });
    } catch (cause) {
      setEtat({ erreur: message(cause) });
    }
  }

  return (
    <li className={`space-y-2 rounded-xl border-l-4 p-3 text-sm ${styleMatiere(document.matiere).doux}`}>
      <div className="flex items-center gap-3">
        <PastilleMatiere nom={document.matiere} />
        <p className="min-w-0 break-words">
          <span className="block font-semibold text-slate-900">{document.titre}</span>
          <span className="text-slate-700">{document.matiere}</span>
        </p>
      </div>
      {document.url ? (
        <a
          className="inline-flex min-h-11 items-center break-all font-semibold text-indigo-700 underline underline-offset-4"
          href={document.url}
          rel="noopener noreferrer"
          target="_blank"
        >
          Ouvrir le lien (nouvel onglet)
        </a>
      ) : (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-slate-900">Lire le texte</summary>
          <p className="whitespace-pre-line break-words text-slate-700">{document.contenu}</p>
        </details>
      )}
      {!pourEleve ? null : carnetId ? (
        <p role="status">
          Ajouté.{" "}
          <Link className={boutonAction} href={`/dashboard/carnets/${carnetId}`}>
            Ouvrir le carnet de {document.matiere}
          </Link>
        </p>
      ) : (
        <button
          aria-label={`Ajouter à mon carnet : ${document.titre}`}
          className={bouton}
          disabled={etat === "envoi"}
          onClick={() => void ajouter()}
          type="button"
        >
          {etat === "envoi" ? "Ajout…" : "Ajouter à mon carnet"}
        </button>
      )}
      {etat && typeof etat === "object" && "erreur" in etat ? (
        <p className="font-medium text-rose-800" role="alert">
          {etat.erreur}
        </p>
      ) : null}
    </li>
  );
}
