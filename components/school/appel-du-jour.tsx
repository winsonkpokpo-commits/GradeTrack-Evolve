"use client";

import { useEffect, useState } from "react";
import { CircleCheck, Clock, UserCheck } from "lucide-react";

import { boutonClair } from "@/components/ui/boutons";
import { fetchAppel, type AppelJour } from "@/lib/api/appel";
import { cleSeance, maintenant, resumeAppel, seanceAOuvrir } from "@/lib/classe/appel";
import { useT } from "@/lib/langue/contexte";

/** Où en est l'appel aujourd'hui, et un seul bouton pour le faire. */
export function AppelDuJour({ classeId, onOuvrir }: { classeId: string; onOuvrir: () => void }) {
  const t = useT();
  const [donnees, setDonnees] = useState<AppelJour | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let actif = true;
    fetchAppel(classeId, maintenant().jour)
      .then((lues) => actif && setDonnees(lues))
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, [classeId]);

  const seances = donnees?.seances ?? [];
  const aFaire = donnees ? seanceAOuvrir(seances, maintenant().heure) : null;
  const dernier = seances.filter((s) => s.appel_id).at(-1);
  const effectif = donnees?.eleves.length ?? 0;
  const absents = dernier?.absences.filter((a) => a.statut === "absent").length ?? 0;

  return (
    <section aria-labelledby="appel-du-jour" className="flex flex-col rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
      <h2 className="text-2xl font-bold" id="appel-du-jour">
        {t("L’appel")}
      </h2>
      {erreur ? (
        <p className="mt-3">{t("L’appel du jour n’a pas pu être chargé.")}</p>
      ) : !donnees ? (
        <p className="mt-3" role="status">
          {t("Chargement des séances…")}
        </p>
      ) : effectif === 0 ? (
        <p className="mt-3 text-indigo-50">{t("Aucun élève dans cette classe pour l’instant.")}</p>
      ) : (
        <>
          <p className="mt-2 font-titre text-7xl font-bold tabular-nums tracking-tighter">
            {dernier ? effectif - absents : effectif}
            <span className="text-xl tracking-normal text-indigo-200">
              {dernier ? `/${effectif} présents` : effectif > 1 ? t(" élèves") : t(" élève")}
            </span>
          </p>
          {seances.length ? (
            <ul className="mt-4 divide-y divide-indigo-700 border-y border-indigo-700">
              {seances.map((s) => {
                const Icone = s.appel_id ? CircleCheck : Clock;
                return (
                  <li className="flex items-start gap-3 py-3" key={cleSeance(s)}>
                    <Icone
                      aria-hidden="true"
                      className={`mt-0.5 h-5 w-5 shrink-0 ${s.appel_id ? "text-sauge-clair" : "text-sable"}`}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold">
                        <span className="tabular-nums">
                          {s.heure_debut} – {s.heure_fin}
                        </span>
                        , {t(s.matiere)}</p>
                      <p className="text-sm text-indigo-100">
                        {s.appel_id ? t("Appel fait : {0}", resumeAppel(s.absences, t)) : t("Appel à faire")}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-indigo-50">{t("Aucune séance prévue aujourd’hui dans l’emploi du temps.")}</p>
          )}
        </>
      )}
      <div className="mt-auto pt-6">
        <button className={`w-full ${boutonClair}`} onClick={onOuvrir} type="button">
          <UserCheck aria-hidden="true" className="h-4 w-4" />
          {aFaire && !aFaire.appel_id ? t("Faire l’appel") : t("Ouvrir l’appel")}
        </button>
      </div>
    </section>
  );
}
