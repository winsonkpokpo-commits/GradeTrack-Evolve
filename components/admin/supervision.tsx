"use client";

import { useEffect, useState } from "react";
import {
  Building2, CheckCircle2, GraduationCap, Hourglass, LayoutGrid, RefreshCw, ShieldCheck, Sparkles, UserPlus, Users,
  type LucideIcon,
} from "lucide-react";

import { fetchSupervision, type Supervision } from "@/lib/api/supervision";
import { quand } from "@/lib/suivi/nouveautes";

const nombre = new Intl.NumberFormat("fr-FR");
// Les dates viennent sans heure : lues et écrites en UTC, elles ne glissent pas d'un jour.
const jourCourt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const accord = (n: number, mot: string) => `${nombre.format(n)} ${mot}${n > 1 ? "s" : ""}`;
const carte = "rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card";

export function SupervisionSysteme() {
  const [donnees, setDonnees] = useState<Supervision | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  const [relance, setRelance] = useState(0);

  useEffect(() => {
    let actif = true;
    setChargement(true);
    fetchSupervision()
      .then((lues) => {
        if (!actif) return;
        setDonnees(lues);
        setErreur(null);
      })
      .catch((cause) => {
        if (!actif) return;
        // Pas d'anciens chiffres sous une erreur.
        setDonnees(null);
        setErreur(cause instanceof Error ? cause.message : "La supervision n’a pas pu être chargée.");
      })
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [relance]);

  return (
    <div aria-busy={chargement} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-slate-700">
          <ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-700" />
          Des nombres seulement : aucune note, aucun message, aucun nom d’élève.
        </p>
        <button
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          disabled={chargement}
          onClick={() => setRelance((n) => n + 1)}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
          Actualiser
        </button>
      </div>
      {erreur ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{erreur}</p>
      ) : null}
      {!donnees && !erreur ? <p className="text-sm text-slate-700" role="status">Chargement de la supervision…</p> : null}
      {donnees ? <Contenu donnees={donnees} /> : null}
    </div>
  );
}

function Contenu({ donnees }: { donnees: Supervision }) {
  const { comptes, ecoles, semaines, ia, demandes } = donnees;
  const enAttente = demandes.reduce((total, d) => total + d.nb, 0);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Chiffre icone={Building2} label="Écoles" valeur={ecoles.length} />
        <Chiffre icone={GraduationCap} label="Élèves" valeur={comptes.eleves} />
        <Chiffre icone={Users} label="Parents" valeur={comptes.parents} />
        <Chiffre icone={UserPlus} label="Professeurs" valeur={comptes.professeurs} />
        <Chiffre icone={ShieldCheck} label="Directions" valeur={comptes.directions} />
      </dl>

      <section className={`${carte} ${enAttente ? "!border-amber-300 !bg-amber-50" : ""}`}>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          {enAttente ? <Hourglass aria-hidden="true" className="h-5 w-5 text-amber-800" /> : <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-emerald-700" />}
          {enAttente ? `${accord(enAttente, "demande")} d’accès en attente` : "Aucune demande d’accès en attente"}
        </h2>
        {enAttente ? (
          <ul className="mt-3 space-y-2">
            {demandes.map((d) => (
              <li className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm text-slate-800" key={`${d.ecole}-${d.depuis}`}>
                <span>
                  <strong className="font-semibold text-slate-900">{d.ecole}</strong>
                  {d.ville ? `, ${d.ville}` : ""} : {nombre.format(d.nb)}
                </span>
                <time dateTime={d.depuis}>depuis : {quand(d.depuis)}</time>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Barres
          colonne="Semaine du"
          icone={UserPlus}
          points={semaines.map((s) => ({ jour: s.debut, valeur: s.comptes }))}
          sousTitre="Par semaine, depuis deux mois"
          titre="Comptes créés"
          dernier="cette semaine"
        />
        <Barres
          colonne="Jour"
          icone={Sparkles}
          points={ia.map((j) => ({ jour: j.jour, valeur: j.demandes }))}
          sousTitre="Par jour, depuis deux semaines"
          titre="Demandes à l’IA"
          dernier="aujourd’hui"
          note="Si les barres montent vite, la limite gratuite approche. Le chiffre exact est dans Cloudflare, page Workers AI."
        />
      </div>

      <section className={carte}>
        <h2 className="text-lg font-semibold text-slate-900">Écoles</h2>
        {ecoles.length === 0 ? <p className="mt-2 text-sm text-slate-700">Aucune école pour l’instant.</p> : (
          <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
            {ecoles.map((e) => (
              <li className="rounded-xl border border-slate-200 p-4" key={e.id}>
                <h3 className="break-words font-semibold text-slate-900">{e.nom}</h3>
                {e.ville ? <p className="text-sm text-slate-700">{e.ville}</p> : null}
                <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-800">
                  <Compte icone={LayoutGrid} texte={accord(e.classes, "classe")} />
                  <Compte icone={Users} texte={accord(e.professeurs, "professeur")} />
                  <Compte icone={GraduationCap} texte={accord(e.eleves, "élève")} />
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Chiffre({ icone: Icone, label, valeur }: { icone: LucideIcon; label: string; valeur: number }) {
  return (
    <div className={`${carte} !p-4 max-lg:last:col-span-2`}>
      <dt className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <Icone aria-hidden="true" className="h-5 w-5 text-indigo-700" />
        {label}
      </dt>
      <dd className="mt-1 text-3xl font-bold text-slate-900">{nombre.format(valeur)}</dd>
    </div>
  );
}

function Compte({ icone: Icone, texte }: { icone: LucideIcon; texte: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <Icone aria-hidden="true" className="h-4 w-4 text-slate-500" />
      {texte}
    </li>
  );
}

type Point = { jour: string; valeur: number };

/** Petit graphique en barres ; les mêmes chiffres se lisent dans le tableau dessous. */
function Barres({ titre, sousTitre, icone: Icone, points, colonne, dernier, note }: {
  titre: string; sousTitre: string; icone: LucideIcon; points: Point[]; colonne: string; dernier: string; note?: string;
}) {
  const maximum = Math.max(1, ...points.map((p) => p.valeur));
  const plusHaute = points.findIndex((p) => p.valeur === maximum);
  const fin = points.length - 1;
  const date = (p: Point) => jourCourt.format(new Date(p.jour));
  return (
    <section className={carte}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Icone aria-hidden="true" className="h-5 w-5 text-indigo-700" />
            {titre}
          </h2>
          <p className="text-sm text-slate-700">{sousTitre}</p>
        </div>
        <p className="shrink-0 text-right text-sm text-slate-700">
          <strong className="block text-2xl font-bold text-slate-900">{nombre.format(points[fin]?.valeur ?? 0)}</strong>
          {dernier}
        </p>
      </div>
      <div aria-hidden="true" className="mt-4">
        <div className="flex h-36 items-end gap-1.5 border-b border-slate-300 pt-6">
          {points.map((p, i) => (
            <div className="group relative flex h-full flex-1 items-end justify-center" key={p.jour}>
              <div
                className={`relative w-full max-w-8 rounded-t ${i === fin ? "bg-indigo-700" : "bg-indigo-400"} group-hover:bg-indigo-900`}
                style={{ height: `${(p.valeur / maximum) * 100}%`, minHeight: p.valeur ? 4 : 0 }}
              >
                <span className={`absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap pb-0.5 text-sm font-semibold text-slate-900 ${i === plusHaute && p.valeur ? "" : "opacity-0 group-hover:opacity-100"}`}>
                  {nombre.format(p.valeur)}
                </span>
              </div>
            </div>
          ))}
        </div>
        {points.length ? (
          <div className="mt-1 flex justify-between text-sm text-slate-700">
            <span>{date(points[0])}</span>
            <span>{date(points[fin])}</span>
          </div>
        ) : null}
      </div>
      {note ? <p className="mt-3 text-sm text-slate-700">{note}</p> : null}
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">Voir les chiffres</summary>
        <table className="w-full text-left text-sm text-slate-800">
          <caption className="sr-only">{titre}</caption>
          <thead>
            <tr>
              <th className="py-1 font-semibold" scope="col">{colonne}</th>
              <th className="py-1 text-right font-semibold" scope="col">{titre}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {[...points].reverse().map((p) => (
              <tr key={p.jour}>
                <th className="py-1.5 font-normal" scope="row">{date(p)}</th>
                <td className="py-1.5 text-right tabular-nums">{nombre.format(p.valeur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
