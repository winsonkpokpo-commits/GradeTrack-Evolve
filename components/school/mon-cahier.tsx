"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlarmClock, CheckCircle2, PartyPopper } from "lucide-react";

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
 * n'ont rien écrit. L'élève coche s'il le souhaite ; son parent lit seulement.
 */
export function MonCahier({ eleveId, complet = false }: { eleveId?: string; complet?: boolean }) {
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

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
    setRefus(null);
    marquer(travail.id, !travail.fait);
    try {
      await cocherTravail(travail.id, !travail.fait);
    } catch (cause) {
      marquer(travail.id, travail.fait);
      setRefus(message(cause));
    }
  }

  const faits = travaux.filter((t) => t.fait).length;

  return (
    <section className={carte}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Travail à faire</h2>
        {travaux.length ? (
          <label className="flex items-center gap-3 text-sm font-semibold text-slate-900">
            <progress className="w-32 accent-emerald-700" max={travaux.length} value={faits} />
            {faits === travaux.length ? "Tout est fait, bravo !" : `${faits} sur ${travaux.length} fait${faits > 1 ? "s" : ""}`}
          </label>
        ) : null}
      </div>
      {refus ? (
        <p className="mt-2 text-sm font-medium text-rose-800" role="alert">
          {refus}
        </p>
      ) : null}
      {travaux.length ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {parEcheance(travaux).map((g) => (
            <div key={g.cle}>
              <EnTeteJour cle={g.cle} />
              <ul className="mt-2 space-y-2">
                {g.travaux.map((t) => (
                  <li key={t.id}>
                    <Carte onCocher={eleveId ? undefined : () => void cocher(t)} travail={t} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 flex items-center gap-2 text-sm text-slate-700">
          <PartyPopper aria-hidden="true" className="h-5 w-5 text-emerald-700" />
          Rien à rendre pour l’instant.
        </p>
      )}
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

function Carte({ travail: t, onCocher }: { travail: Travail; onCocher?: () => void }) {
  const cadre = `flex items-start gap-3 rounded-xl border-l-4 p-3 ${styleMatiere(t.matiere).doux}`;
  const contenu = (
    <>
      <PastilleMatiere nom={t.matiere} />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold text-slate-900">{t.matiere}</span>
        <span className={`block whitespace-pre-line break-words text-slate-800 ${t.fait ? "line-through" : ""}`}>{t.travail}</span>
      </span>
    </>
  );
  if (onCocher) {
    return (
      <label className={`${cadre} cursor-pointer`}>
        {contenu}
        <input checked={t.fait} className="h-7 w-7 shrink-0 accent-emerald-700" onChange={onCocher} type="checkbox" />
      </label>
    );
  }
  return (
    <div className={cadre}>
      {contenu}
      {t.fait ? (
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-emerald-800">
          <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
          Fait
        </span>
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
          <Link className="font-semibold text-indigo-700 underline underline-offset-4" href={`/dashboard/carnets/${carnetId}`}>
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
