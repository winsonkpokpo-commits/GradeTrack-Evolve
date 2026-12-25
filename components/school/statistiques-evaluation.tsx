"use client";

import type { NoteEleve } from "@/lib/api/evaluations";
import { statistiquesEvaluation } from "@/lib/classe/statistiques";
import { parLocale } from "@/lib/langue/formats";
import type { Traducteur } from "@/lib/langue/traduire";
import { useT } from "@/lib/langue/contexte";

const nombre = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
const lire = (t: Traducteur, valeur: number | null) => (valeur === null ? "—" : nombre(t).format(valeur));

/** Résultats de la classe à cette évaluation, mis à jour pendant la saisie. */
export function StatistiquesEvaluation({ lignes, bareme }: { lignes: NoteEleve[]; bareme: number }) {
  const t = useT();
  const s = statistiquesEvaluation(lignes, bareme);
  if (s.presents === 0) return null;
  const sur = `/${nombre(t).format(bareme)}`;
  const saisies = s.presents + s.absents + s.dispenses;
  const maximum = Math.max(...s.tranches.map((tranche) => tranche.nombre));
  const chiffres = [
    {
      label: t("Moyenne"),
      valeur: `${lire(t, s.moyenne)}${sur}`,
      detail: s.absents ? t("{0}{1} avec les absents à 0", lire(t, s.moyenneAvecAbsents), sur) : undefined,
    },
    { label: t("Meilleure note"), valeur: `${lire(t, s.max)}${sur}` },
    { label: t("Plus basse note"), valeur: `${lire(t, s.min)}${sur}` },
    { label: t("Sous {0}", nombre(t).format(bareme / 2)), valeur: `${s.sousLaMoyenne} / ${s.presents}` },
  ];
  return (
    <section aria-labelledby="stats-titre" className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h4 id="stats-titre" className="text-sm font-semibold text-slate-900">{t("Résultats de la classe")}</h4>
      <p className="text-sm text-slate-700">
        {t("{0} élève{1} composé{2}{3}{4}", s.presents, s.presents > 1 ? t("s ont") : t(" a"), s.absents ? t(" · {0} absent{1}", s.absents, s.absents > 1 ? "s" : "") : "", s.dispenses ? t(" · {0} dispensé{1}", s.dispenses, s.dispenses > 1 ? "s" : "") : "", saisies < lignes.length ? t(" · {0} sans note pour l’instant", lignes.length - saisies) : "")}
      </p>
      <div className="mt-3 grid gap-5 md:grid-cols-2">
        <dl className="grid grid-cols-2 gap-3">
          {chiffres.map((c) => (
            <div key={c.label}>
              <dt className="text-sm text-slate-600">{c.label}</dt>
              <dd className="text-xl font-bold tabular-nums text-slate-900">{c.valeur}</dd>
              {c.detail ? <dd className="text-sm text-slate-600">{c.detail}</dd> : null}
            </div>
          ))}
        </dl>
        <div>
          <p className="text-sm text-slate-600" id="stats-repartition">{t("Répartition des notes")}</p>
          <ul aria-labelledby="stats-repartition" className="mt-1.5 space-y-1.5">
            {s.tranches.map((tranche, i) => (
              <li key={tranche.de} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2 text-sm">
                <span className="text-slate-700">
                  {i === 3 ? t("{0} et plus", nombre(t).format(tranche.de)) : t("De {0} à moins de {1}", nombre(t).format(tranche.de), nombre(t).format(tranche.a))}
                </span>
                <span aria-hidden="true" className="block h-3.5">
                  {tranche.nombre ? (
                    <span className="block h-full rounded-r bg-indigo-600" style={{ width: `${(tranche.nombre / maximum) * 100}%` }} />
                  ) : null}
                </span>
                <span className="text-right font-semibold tabular-nums text-slate-900">{tranche.nombre}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
