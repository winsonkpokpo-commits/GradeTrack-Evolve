"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";

import { boutonClair, boutonNuit } from "@/components/ui/boutons";
import {
  enregistrerAppel,
  fetchAppel,
  supprimerAppel,
  type AppelJour,
  type SeanceAppel,
  type StatutAbsence,
} from "@/lib/api/appel";
import { cleSeance, jourLong, maintenant, resumeAppel, seanceAOuvrir } from "@/lib/classe/appel";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const carte = "rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";
const principal =
  "min-h-11 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60";
const secondaire =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";
const etiquette = "mb-1 block text-sm font-medium text-slate-700";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** Appel d'une classe : tout le monde est présent, on ne touche que les absents et les retards. */
export function AppelPanel({ classeId }: { classeId: string }) {
  const t = useT();
  const id = useId();
  const [jour, setJour] = useState(() => maintenant().jour);
  const [donnees, setDonnees] = useState<AppelJour | null>(null);
  const [ouverte, setOuverte] = useState<SeanceAppel | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);
  const demande = useRef(0);

  const charger = useCallback(
    async (choisir: boolean) => {
      const numero = ++demande.current;
      setErreur(null);
      try {
        const lues = await fetchAppel(classeId, jour);
        if (numero !== demande.current) return;
        setDonnees(lues);
        const { jour: aujourdhui, heure } = maintenant();
        // Aujourd'hui, la séance en cours s'ouvre seule.
        if (choisir) setOuverte(jour === aujourdhui ? seanceAOuvrir(lues.seances, heure) : null);
      } catch (cause) {
        if (numero === demande.current) setErreur(message(t, cause));
      }
    },
    [classeId, jour, t],
  );

  useEffect(() => {
    setDonnees(null);
    setOuverte(null);
    setStatut(null);
    void charger(true);
    const compteur = demande;
    return () => {
      compteur.current++;
    };
  }, [charger]);

  async function terminer(texte: string) {
    setOuverte(null);
    setStatut(texte);
    await charger(false);
  }

  return (
    <div className="space-y-6">
      <section className={carte}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold">{t("Appel du {0}", jourLong(jour, t))}</h2>
            <p className="mt-1 text-sm text-slate-700">{t("Tous les élèves sont présents : touchez seulement les autres.")}</p>
          </div>
          <div className="w-full sm:w-auto">
            <label className={etiquette} htmlFor={`${id}-jour`}>
              {t("Jour")}
            </label>
            <input
              className={champ}
              id={`${id}-jour`}
              max={maintenant().jour}
              onChange={(event) => event.target.value && setJour(event.target.value)}
              type="date"
              value={jour}
            />
          </div>
        </div>
        <p className="mt-3 text-sm font-medium text-emerald-800 empty:hidden" role="status">
          {statut}
        </p>
        {erreur ? (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
            <p>{t(erreur)}</p>
            <button className={`${secondaire} mt-3`} onClick={() => void charger(donnees === null)} type="button">
              {t("Réessayer")}
            </button>
          </div>
        ) : null}
        {!donnees ? (
          erreur ? null : (
            <p className="mt-4 text-sm text-slate-600" role="status">
              {t("Chargement des séances…")}
            </p>
          )
        ) : donnees.eleves.length === 0 ? (
          <p className="mt-4 text-sm text-slate-700">{t("Aucun élève dans cette classe pour l’instant.")}</p>
        ) : (
          <>
            {donnees.seances.length > 0 ? (
              <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {donnees.seances.map((s) => (
                  <li className="flex flex-wrap items-center justify-between gap-3 p-3" key={cleSeance(s)}>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        <span className="tabular-nums">
                          {s.heure_debut} – {s.heure_fin}
                        </span>{" "}
                        · {t(s.matiere)}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-sm text-slate-700">
                        {s.appel_id ? (
                          <>
                            <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-700" />
                            {t("Appel fait{0} : {1}", s.auteur ? t(" par {0}", s.auteur) : "", resumeAppel(s.absences, t))}
                          </>
                        ) : (
                          t("Appel à faire")
                        )}
                      </p>
                    </div>
                    {s.modifiable ? (
                      <button
                        aria-label={t("{0} l’appel de {1}, {2}", s.appel_id ? t("Corriger") : t("Faire"), s.heure_debut, t(s.matiere))}
                        className={s.appel_id ? secondaire : principal}
                        onClick={() => {
                          setStatut(null);
                          setOuverte(s);
                        }}
                        type="button"
                      >
                        {s.appel_id ? t("Corriger") : t("Faire l’appel")}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-700">{t("Aucune séance prévue ce jour dans l’emploi du temps.")}</p>
            )}
            {!donnees.ouvert ? (
              <p className="mt-3 text-sm text-slate-700">
                {t("L’appel de ce jour ne se modifie plus : la date est trop ancienne ou la période est close.")}
              </p>
            ) : donnees.matieres.length > 0 && !ouverte ? (
              <AutreSeance donnees={donnees} onOuvrir={setOuverte} ouvert={donnees.seances.length === 0} />
            ) : null}
          </>
        )}
      </section>
      {ouverte && donnees ? (
        <Feuille
          classeId={classeId}
          eleves={donnees.eleves}
          jour={jour}
          key={cleSeance(ouverte)}
          onFermer={() => setOuverte(null)}
          onTermine={terminer}
          seance={ouverte}
        />
      ) : null}
    </div>
  );
}

/** Séance hors emploi du temps : remplacement, ou emploi du temps pas encore saisi. */
function AutreSeance({
  donnees,
  ouvert,
  onOuvrir,
}: {
  donnees: AppelJour;
  ouvert: boolean;
  onOuvrir: (seance: SeanceAppel) => void;
}) {
  const t = useT();
  const id = useId();
  const heure = Math.min(Number(maintenant().heure.slice(0, 2)), 22);
  const [erreur, setErreur] = useState(false);

  function soumettre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const saisie = {
      matiere_id: String(f.get("matiere")),
      heure_debut: String(f.get("debut")),
      heure_fin: String(f.get("fin")),
    };
    if (saisie.heure_fin <= saisie.heure_debut) {
      setErreur(true);
      return;
    }
    setErreur(false);
    const existante = donnees.seances.find((s) => cleSeance(s) === cleSeance(saisie));
    onOuvrir(
      existante ?? {
        ...saisie,
        matiere: donnees.matieres.find((m) => m.matiere_id === saisie.matiere_id)?.nom ?? "",
        appel_id: null,
        auteur: null,
        modifiable: true,
        absences: [],
      },
    );
  }

  return (
    <details className="mt-4 rounded-xl border border-slate-200 p-4" open={ouvert}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">{t("Autre séance")}</summary>
      <form className="mt-3 grid gap-3 sm:grid-cols-4 sm:items-end" onSubmit={soumettre}>
        <div>
          <label className={etiquette} htmlFor={`${id}-matiere`}>
            {t("Matière")}
          </label>
          <select className={champ} id={`${id}-matiere`} name="matiere">
            {donnees.matieres.map((m) => (
              <option key={m.matiere_id} value={m.matiere_id}>
                {m.nom}
              </option>
            ))}
          </select>
        </div>
        {(
          [
            ["debut", t("Début"), heure],
            ["fin", t("Fin"), heure + 1],
          ] as const
        ).map(([nom, label, h]) => (
          <div key={nom}>
            <label className={etiquette} htmlFor={`${id}-${nom}`}>
              {label}
            </label>
            <input
              aria-describedby={erreur ? `${id}-erreur` : undefined}
              aria-invalid={erreur || undefined}
              className={champ}
              defaultValue={`${String(h).padStart(2, "0")}:00`}
              id={`${id}-${nom}`}
              name={nom}
              required
              type="time"
            />
          </div>
        ))}
        <button className={principal} type="submit">
          {t("Ouvrir la liste")}
        </button>
        {erreur ? (
          <p className="text-sm font-medium text-rose-800 sm:col-span-4" id={`${id}-erreur`} role="alert">
            {t("L’heure de fin doit suivre l’heure de début.")}
          </p>
        ) : null}
      </form>
    </details>
  );
}

function Feuille({
  classeId,
  jour,
  seance,
  eleves,
  onTermine,
  onFermer,
}: {
  classeId: string;
  jour: string;
  seance: SeanceAppel;
  eleves: AppelJour["eleves"];
  onTermine: (texte: string) => Promise<void>;
  onFermer: () => void;
}) {
  const t = useT();
  const titre = useRef<HTMLHeadingElement>(null);
  const [marques, setMarques] = useState<Record<string, StatutAbsence>>(() =>
    Object.fromEntries(
      seance.absences
        .filter((a) => eleves.some((e) => e.inscription_id === a.inscription_id))
        .map((a) => [a.inscription_id, a.statut]),
    ),
  );
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const absences = Object.entries(marques).map(([inscription_id, statut]) => ({ inscription_id, statut }));
  const resume = resumeAppel(absences, t);

  useEffect(() => titre.current?.focus(), []);

  function basculer(inscription: string, statut: StatutAbsence) {
    setMarques(({ [inscription]: actuel, ...autres }) =>
      actuel === statut ? autres : { ...autres, [inscription]: statut },
    );
  }

  async function agir(action: () => Promise<unknown>, texte: string) {
    setEnvoi(true);
    setErreur(null);
    try {
      await action();
    } catch (cause) {
      // La liste reste à l'écran : rien à refaire après une coupure.
      setErreur(message(t, cause));
      setEnvoi(false);
      return;
    }
    await onTermine(texte);
  }

  return (
    <section className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
      <h3 className="font-titre text-2xl font-bold focus:outline-none" ref={titre} tabIndex={-1}>
        {t(seance.matiere)} · {seance.heure_debut} – {seance.heure_fin}</h3>
      <p aria-hidden="true" className="mt-1 font-titre text-6xl font-bold tabular-nums tracking-tighter">
        {eleves.length - absences.filter((a) => a.statut === "absent").length}
        <span className="text-xl tracking-normal text-indigo-200">{t("/{0} présents", eleves.length)}</span>
      </p>
      <ul className="mt-4 divide-y divide-indigo-700 border-t border-indigo-700">
        {eleves.map((eleve) => {
          const nom = [eleve.nom?.toUpperCase(), eleve.prenom].filter(Boolean).join(" ") || t("Élève");
          return (
            <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={eleve.inscription_id}>
              <span className="min-w-0 flex-1 font-semibold">{nom}</span>
              <span className="flex gap-2">
                {(["absent", "retard"] as const).map((statut) => (
                  <button
                    aria-label={t("{0} : {1}", nom, statut === "absent" ? t("absent") : t("en retard"))}
                    aria-pressed={marques[eleve.inscription_id] === statut}
                    className="inline-flex min-h-11 min-w-20 scroll-mb-32 items-center justify-center rounded-xl border border-indigo-300 px-3 text-sm font-semibold hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:border-sable aria-pressed:bg-sable aria-pressed:text-indigo-900 aria-pressed:underline aria-pressed:decoration-2 aria-pressed:underline-offset-4"
                    key={statut}
                    onClick={() => basculer(eleve.inscription_id, statut)}
                    type="button"
                  >
                    {statut === "absent" ? t("Absent") : t("Retard")}
                  </button>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      {/* Toujours visible : inutile de descendre toute la liste. */}
      <div className="sticky bottom-0 -mx-5 -mb-5 mt-3 rounded-b-3xl border-t border-indigo-700 bg-indigo-900 p-4 sm:-mx-7 sm:-mb-7 sm:px-7">
        {erreur ? (
          <p className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
            {t(erreur)}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button
            className={boutonClair}
            disabled={envoi}
            onClick={() =>
              void agir(
                () =>
                  enregistrerAppel(classeId, {
                    matiere_id: seance.matiere_id,
                    jour,
                    heure_debut: seance.heure_debut,
                    heure_fin: seance.heure_fin,
                    absences,
                  }),
                t("Appel enregistré : {0}.", resume),
              )
            }
            type="button"
          >
            {t("Enregistrer : {0}", resume)}
          </button>
          <button className={boutonNuit} disabled={envoi} onClick={onFermer} type="button">
            {t("Annuler")}
          </button>
          {seance.appel_id ? (
            <button
              className={boutonNuit}
              disabled={envoi}
              onClick={() => {
                const appelId = seance.appel_id as string;
                if (window.confirm(t("Supprimer cet appel, avec ses absences et leurs justifications ?"))) {
                  void agir(() => supprimerAppel(appelId), t("Appel supprimé."));
                }
              }}
              type="button"
            >
              {t("Supprimer l’appel")}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
