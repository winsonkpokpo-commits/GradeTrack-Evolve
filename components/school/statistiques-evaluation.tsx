import type { NoteEleve } from "@/lib/api/evaluations";
import { statistiquesEvaluation } from "@/lib/classe/statistiques";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const lire = (valeur: number | null) => (valeur === null ? "—" : nombre.format(valeur));

/** Résultats de la classe à cette évaluation, mis à jour pendant la saisie. */
export function StatistiquesEvaluation({ lignes, bareme }: { lignes: NoteEleve[]; bareme: number }) {
  const s = statistiquesEvaluation(lignes, bareme);
  if (s.presents === 0) return null;
  const sur = `/${nombre.format(bareme)}`;
  const saisies = s.presents + s.absents + s.dispenses;
  const maximum = Math.max(...s.tranches.map((t) => t.nombre));
  const chiffres = [
    {
      label: "Moyenne",
      valeur: `${lire(s.moyenne)}${sur}`,
      detail: s.absents ? `${lire(s.moyenneAvecAbsents)}${sur} avec les absents à 0` : undefined,
    },
    { label: "Meilleure note", valeur: `${lire(s.max)}${sur}` },
    { label: "Plus basse note", valeur: `${lire(s.min)}${sur}` },
    { label: `Sous ${nombre.format(bareme / 2)}`, valeur: `${s.sousLaMoyenne} / ${s.presents}` },
  ];
  return (
    <section aria-labelledby="stats-titre" className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h4 id="stats-titre" className="text-sm font-semibold text-slate-900">Résultats de la classe</h4>
      <p className="text-sm text-slate-700">
        {s.presents} élève{s.presents > 1 ? "s ont" : " a"} composé
        {s.absents ? ` · ${s.absents} absent${s.absents > 1 ? "s" : ""}` : ""}
        {s.dispenses ? ` · ${s.dispenses} dispensé${s.dispenses > 1 ? "s" : ""}` : ""}
        {saisies < lignes.length ? ` · ${lignes.length - saisies} sans note pour l’instant` : ""}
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
          <p className="text-sm text-slate-600" id="stats-repartition">Répartition des notes</p>
          <ul aria-labelledby="stats-repartition" className="mt-1.5 space-y-1.5">
            {s.tranches.map((t, i) => (
              <li key={t.de} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2 text-sm">
                <span className="text-slate-700">
                  {i === 3 ? `${nombre.format(t.de)} et plus` : `De ${nombre.format(t.de)} à moins de ${nombre.format(t.a)}`}
                </span>
                <span aria-hidden="true" className="block h-3.5">
                  {t.nombre ? (
                    <span className="block h-full rounded-r bg-indigo-600" style={{ width: `${(t.nombre / maximum) * 100}%` }} />
                  ) : null}
                </span>
                <span className="text-right font-semibold tabular-nums text-slate-900">{t.nombre}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
