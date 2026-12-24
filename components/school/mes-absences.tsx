"use client";

import { useEffect, useState } from "react";

import { fetchMesAbsences, type AbsenceFamille } from "@/lib/api/appel";
import { heuresManquees, jourLong } from "@/lib/classe/appel";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const VISIBLES = 5;

function Ligne({ a }: { a: AbsenceFamille }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
      <div>
        <p className="font-medium text-slate-900">
          <span className="first-letter:uppercase">{jourLong(a.jour)}</span>, {a.heure_debut} – {a.heure_fin}
        </p>
        <p className="text-slate-700">
          {a.matiere} : {a.statut === "absent" ? "absent" : "en retard"}
        </p>
      </div>
      <p className={a.justifie ? "text-slate-700" : "font-semibold text-red-800"}>
        {a.justifie ? `Justifié${a.motif ? ` : ${a.motif}` : ""}` : "Non justifié"}
      </p>
    </li>
  );
}

/** Absences signalées par l'école, pour l'élève ou son parent. Rien tant qu'il n'y en a pas. */
export function MesAbsences({ eleveId }: { eleveId?: string }) {
  const [absences, setAbsences] = useState<AbsenceFamille[]>([]);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let actif = true;
    fetchMesAbsences(eleveId)
      .then((liste) => actif && setAbsences(liste))
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, [eleveId]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        Les absences n’ont pas pu être chargées. Actualisez la page dans un instant.
      </p>
    );
  }
  if (absences.length === 0) return null;

  const nonJustifiees = absences.filter((a) => !a.justifie).length;
  return (
    <section className={`rounded-3xl p-5 sm:p-7 ${nonJustifiees ? "bg-terre" : "bg-indigo-50"}`}>
      <h2 className="text-2xl font-bold">Absences et retards</h2>
      <p className="mt-1 text-sm text-slate-700">
        {nombre.format(heuresManquees(absences))} h d’absence au total.{" "}
        {nonJustifiees
          ? `${nonJustifiees} à justifier auprès de la vie scolaire de l’école.`
          : "Tout est justifié."}
      </p>
      <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white px-4">
        {absences.slice(0, VISIBLES).map((a) => (
          <Ligne a={a} key={`${a.jour}-${a.heure_debut}-${a.matiere}`} />
        ))}
      </ul>
      {absences.length > VISIBLES ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">
            Voir les {absences.length - VISIBLES} plus anciennes
          </summary>
          <ul className="divide-y divide-slate-200 rounded-2xl bg-white px-4">
            {absences.slice(VISIBLES).map((a) => (
              <Ligne a={a} key={`${a.jour}-${a.heure_debut}-${a.matiere}`} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
