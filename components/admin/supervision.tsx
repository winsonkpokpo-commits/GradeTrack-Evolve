"use client";

import { useEffect, useState } from "react";
import {
  CircleAlert, CircleCheck, GraduationCap, LayoutGrid, RefreshCw, ShieldCheck, Sparkles, UserPlus, Users,
  type LucideIcon,
} from "lucide-react";

import { AccueilPhoto } from "@/components/ui/accueil-photo";
import { boutonClair } from "@/components/ui/boutons";
import { fetchSupervision, type Supervision } from "@/lib/api/supervision";
import { quand } from "@/lib/suivi/nouveautes";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";
import type { Traducteur } from "@/lib/langue/traduire";

const nombre = parLocale((locale) => new Intl.NumberFormat(locale));
// Les dates viennent sans heure : lues et écrites en UTC, elles ne glissent pas d'un jour.
const jourCourt = parLocale((locale) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }));
const accord = (t: Traducteur, n: number, mot: string) => `${nombre(t).format(n)} ${t(n > 1 || (n === 0 && t.langue === "en") ? `${mot}s` : mot)}`;

export function SupervisionSysteme() {
  const t = useT();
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
        setErreur(cause instanceof Error ? cause.message : t("La supervision n’a pas pu être chargée."));
      })
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [relance, t]);

  return (
    <div aria-busy={chargement} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <AccueilPhoto
          actions={
            <button
              className={boutonClair}
              disabled={chargement}
              onClick={() => setRelance((n) => n + 1)}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              {t("Actualiser")}
            </button>
          }
          photo="duo"
          texte={
            <>
              {donnees ? <p>{t("{0} sur GradeTrack.", accord(t, donnees.ecoles.length, "école"))}</p> : null}
              <p className="mt-2 flex items-start gap-2 text-base">
                <ShieldCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-sauge-clair" />
                {t("Des nombres seulement : aucune note, aucun message, aucun nom d’élève.")}
              </p>
            </>
          }
          titre="h1"
        >
          {t("Supervision")}
        </AccueilPhoto>
        <section aria-labelledby="comptes" className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
          <h2 className="text-2xl font-bold" id="comptes">
            {t("Comptes")}
          </h2>
          {erreur ? (
            <p className="mt-3" role="alert">
              {t(erreur)}</p>
          ) : donnees ? (
            <Comptes comptes={donnees.comptes} />
          ) : (
            <p className="mt-3" role="status">
              {t("Chargement de la supervision…")}
            </p>
          )}
        </section>
      </div>
      {donnees ? <Contenu donnees={donnees} /> : null}
    </div>
  );
}

function Comptes({ comptes }: { comptes: Supervision["comptes"] }) {
  const t = useT();
  const lignes = [
    { nom: t("Élèves"), valeur: comptes.eleves },
    { nom: t("Parents"), valeur: comptes.parents },
    { nom: t("Professeurs"), valeur: comptes.professeurs },
    { nom: t("Directions"), valeur: comptes.directions },
  ];
  const total = lignes.reduce((somme, l) => somme + l.valeur, 0);
  return (
    <>
      <p className="mt-2 font-titre text-7xl font-bold tabular-nums tracking-tighter">{nombre(t).format(total)}</p>
      <dl className="mt-6 space-y-3.5">
        {lignes.map((l) => (
          <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5" key={l.nom}>
            <dt className="font-medium">{l.nom}</dt>
            <dd className="font-bold tabular-nums">{nombre(t).format(l.valeur)}</dd>
            <dd aria-hidden="true" className="col-span-2 h-2.5 rounded-full bg-indigo-700">
              <span
                className="block h-full rounded-full bg-sauge-clair"
                style={{ width: `${total ? (l.valeur / total) * 100 : 0}%`, minWidth: l.valeur ? "0.625rem" : 0 }}
              />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Contenu({ donnees }: { donnees: Supervision }) {
  const t = useT();
  const { ecoles, semaines, ia, demandes } = donnees;
  const enAttente = demandes.reduce((total, d) => total + d.nb, 0);
  const Etat = enAttente ? CircleAlert : CircleCheck;
  return (
    <>
      <section className={`rounded-3xl p-5 sm:p-7 ${enAttente ? "bg-sable" : "bg-sauge"}`}>
        <h2 className="flex items-start gap-3 text-2xl font-bold">
          <Etat aria-hidden="true" className="mt-1 h-6 w-6 shrink-0" />
          {enAttente ? t("{0} d’accès en attente", accord(t, enAttente, "demande")) : t("Aucune demande d’accès en attente")}
        </h2>
        {enAttente ? (
          <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white px-4">
            {demandes.map((d) => (
              <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-3" key={`${d.ecole}-${d.depuis}`}>
                <span>
                  <strong className="font-semibold">{d.ecole}</strong>
                  {d.ville ? `, ${d.ville}` : ""}{t(" : ")}{nombre(t).format(d.nb)}
                </span>
                <time className="text-sm text-slate-800" dateTime={d.depuis}>
                  {t("depuis : {0}", quand(d.depuis, undefined, t))}
                </time>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <Barres
          colonne={t("Semaine du")}
          fond="bg-indigo-50"
          icone={UserPlus}
          points={semaines.map((s) => ({ jour: s.debut, valeur: s.comptes }))}
          sousTitre={t("Par semaine, depuis deux mois")}
          titre={t("Comptes créés")}
          dernier={t("cette semaine")}
        />
        <Barres
          colonne={t("Jour")}
          fond="bg-sauge"
          icone={Sparkles}
          points={ia.map((j) => ({ jour: j.jour, valeur: j.demandes }))}
          sousTitre={t("Par jour, depuis deux semaines")}
          titre={t("Demandes à Eureka")}
          dernier={t("aujourd’hui")}
          note={t("Si les barres montent vite, la limite gratuite approche. Le chiffre exact est dans Cloudflare, page Workers AI.")}
        />
      </div>

      <section aria-labelledby="ecoles" className="pt-8">
        <h2 className="text-3xl font-bold sm:text-4xl" id="ecoles">
          {t("Les écoles")}
        </h2>
        {ecoles.length === 0 ? (
          <p className="mt-3 text-slate-800">{t("Aucune école pour l’instant.")}</p>
        ) : (
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ecoles.map((e) => {
              const manque = !e.classes ? t("Pas encore de classe") : !e.professeurs ? t("Pas encore de professeur") : null;
              return (
                <li className={`min-w-0 rounded-3xl p-5 sm:p-6 ${manque ? "bg-sable" : "bg-indigo-50"}`} key={e.id}>
                  <h3 className="break-words font-titre text-2xl font-bold leading-tight">{e.nom}</h3>
                  {e.ville ? <p className="text-slate-800">{e.ville}</p> : null}
                  <ul className="mt-4 space-y-2 font-medium">
                    <Compte icone={GraduationCap} texte={accord(t, e.eleves, "élève")} />
                    <Compte icone={LayoutGrid} texte={accord(t, e.classes, "classe")} />
                    <Compte icone={Users} texte={accord(t, e.professeurs, "professeur")} />
                    {manque ? <Compte icone={CircleAlert} texte={manque} /> : null}
                  </ul>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function Compte({ icone: Icone, texte }: { icone: LucideIcon; texte: string }) {
  return (
    <li className="flex items-center gap-2">
      <Icone aria-hidden="true" className="h-5 w-5 shrink-0" />
      {texte}
    </li>
  );
}

type Point = { jour: string; valeur: number };

/** Petit graphique en barres ; les mêmes chiffres se lisent dans le tableau dessous. */
function Barres({ titre, sousTitre, icone: Icone, points, colonne, dernier, note, fond }: {
  titre: string; sousTitre: string; icone: LucideIcon; points: Point[]; colonne: string; dernier: string; note?: string; fond: string;
}) {
  const t = useT();
  const maximum = Math.max(1, ...points.map((p) => p.valeur));
  const plusHaute = points.findIndex((p) => p.valeur === maximum);
  const fin = points.length - 1;
  const date = (p: Point) => jourCourt(t).format(new Date(p.jour));
  return (
    <section className={`rounded-3xl p-5 sm:p-7 ${fond}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <Icone aria-hidden="true" className="h-5 w-5 shrink-0" />
            {titre}
          </h2>
          <p className="text-sm text-slate-800">{sousTitre}</p>
        </div>
        <p className="shrink-0 text-right text-sm text-slate-800">
          <strong className="block font-titre text-4xl font-bold leading-none tabular-nums text-indigo-900">{nombre(t).format(points[fin]?.valeur ?? 0)}</strong>
          {dernier}
        </p>
      </div>
      <div aria-hidden="true" className="mt-4">
        <div className="flex h-36 items-end gap-1.5 border-b border-indigo-400 pt-6">
          {points.map((p, i) => (
            <div className="group relative flex h-full flex-1 items-end justify-center" key={p.jour}>
              <div
                className={`relative w-full max-w-8 rounded-t ${i === fin ? "bg-indigo-900" : "bg-indigo-400"} group-hover:bg-indigo-600`}
                style={{ height: `${(p.valeur / maximum) * 100}%`, minHeight: p.valeur ? 4 : 0 }}
              >
                <span className={`absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap pb-0.5 text-sm font-semibold text-slate-900 ${i === plusHaute && p.valeur ? "" : "opacity-0 group-hover:opacity-100"}`}>
                  {nombre(t).format(p.valeur)}
                </span>
              </div>
            </div>
          ))}
        </div>
        {points.length ? (
          <div className="mt-1 flex justify-between text-sm text-slate-800">
            <span>{date(points[0])}</span>
            <span>{date(points[fin])}</span>
          </div>
        ) : null}
      </div>
      {note ? <p className="mt-3 text-sm text-slate-800">{note}</p> : null}
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">{t("Voir les chiffres")}</summary>
        <table className="w-full text-left text-sm text-slate-800">
          <caption className="sr-only">{titre}</caption>
          <thead>
            <tr>
              <th className="py-1 font-semibold" scope="col">{colonne}</th>
              <th className="py-1 text-right font-semibold" scope="col">{titre}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-indigo-200">
            {[...points].reverse().map((p) => (
              <tr key={p.jour}>
                <th className="py-1.5 font-normal" scope="row">{date(p)}</th>
                <td className="py-1.5 text-right tabular-nums">{nombre(t).format(p.valeur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
