"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarCheck } from "lucide-react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { Eureka } from "@/components/ui/personnages";
import {
  detaillerPlanning,
  fetchProposition,
  validerPlanning,
  type Proposition,
  type SeanceProposee,
} from "@/lib/api/planning";
import { jourLong } from "@/lib/classe/appel";
import { ecarterSeances, seancesEcartees } from "@/lib/planification/ecartees";

const heure = (valeur: string) => valeur.slice(0, 5).replace(":", " h ");
const cle = (s: SeanceProposee) => `${s.date_session} ${s.heure_debut}`;
const erreurDe = (cause: unknown) => (cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.");

function parJour(seances: SeanceProposee[]): [string, SeanceProposee[]][] {
  const jours = new Map<string, SeanceProposee[]>();
  for (const s of seances) jours.set(s.date_session, [...(jours.get(s.date_session) ?? []), s]);
  return [...jours];
}

/**
 * La semaine proposée. L'élève retire ce qu'il ne veut pas, puis valide d'un geste ;
 * Eureka écrit ensuite les étapes. `version` change quand ses moments libres changent.
 */
export function PlanningPropose({
  version,
  onChange,
}: {
  version: string;
  /** Un plan vient d'être créé ou détaillé. */
  onChange: (planId: string) => Promise<void>;
}) {
  const [proposition, setProposition] = useState<Proposition | null>(null);
  const [retirees, setRetirees] = useState<Set<string>>(new Set());
  const [etat, setEtat] = useState<"lecture" | "pret" | "envoi" | "etapes" | "valide" | "ecarte" | "panne">("lecture");
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState("");
  const titre = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let actif = true;
    fetchProposition()
      .then((lue) => {
        if (!actif) return;
        const ecartees = seancesEcartees(lue.date_debut);
        setProposition({
          ...lue,
          seances: lue.seances.filter((s) => !ecartees.has(s.titre)),
          sans_place: lue.sans_place.filter((t) => !ecartees.has(t)),
        });
        setRetirees(new Set());
        setErreur(null);
        // Une validation en cours ou terminée reste affichée.
        setEtat((e) => (e === "lecture" || e === "panne" ? "pret" : e));
      })
      .catch(() => actif && setEtat((e) => (e === "lecture" ? "panne" : e)));
    return () => {
      actif = false;
    };
  }, [version]);

  if (etat === "panne") {
    return (
      <p className="rounded-2xl bg-sable p-4 text-indigo-900" role="status">
        La semaine proposée n’a pas pu être chargée. Actualisez la page dans un instant.
      </p>
    );
  }
  if (etat === "lecture" || !proposition) return null;

  if (etat === "etapes" || etat === "valide" || etat === "ecarte") {
    return (
      <section className="flex items-center gap-4 rounded-3xl bg-sable p-5 sm:p-7">
        <Eureka active={etat === "etapes"} className="w-20 sm:w-24" />
        <div role="status">
          <h2 className="text-2xl font-bold focus:outline-none" ref={titre} tabIndex={-1}>
            {etat === "ecarte" ? "D’accord, pas cette semaine" : "Votre semaine est prête"}
          </h2>
          <p className="mt-1">{bilan}</p>
        </div>
      </section>
    );
  }

  const { seances, sans_place: sansPlace } = proposition;
  if (seances.length === 0 && sansPlace.length === 0) return null;
  const gardees = seances.filter((s) => !retirees.has(cle(s)));

  function basculer(s: SeanceProposee) {
    setRetirees((avant) => {
      const apres = new Set(avant);
      if (!apres.delete(cle(s))) apres.add(cle(s));
      return apres;
    });
  }

  function terminer(suite: "etapes" | "ecarte", texte: string) {
    setEtat(suite);
    setBilan(texte);
    // Les boutons disparaissent : le clavier et le lecteur d'écran restent ici.
    requestAnimationFrame(() => titre.current?.focus());
  }

  async function valider() {
    if (!proposition) return;
    setErreur(null);
    setEtat("envoi");
    let planId: string;
    try {
      planId = (await validerPlanning(gardees)).id;
    } catch (cause) {
      setErreur(erreurDe(cause));
      setEtat("pret");
      return;
    }
    // Un même titre peut être gardé un jour et retiré un autre.
    const titres = new Set(gardees.map((s) => s.titre));
    ecarterSeances(
      seances.filter((s) => !titres.has(s.titre)).map((s) => s.titre),
      proposition.date_debut,
      proposition.date_fin,
    );
    terminer("etapes", "Séances enregistrées. Eureka écrit les étapes de chacune…");
    await onChange(planId).catch(() => undefined);
    try {
      await detaillerPlanning(planId);
      await onChange(planId);
      setBilan("Chaque séance a ses étapes, dans « Mes plans d’étude ».");
    } catch {
      setBilan("Vos séances sont enregistrées. Eureka n’a pas pu écrire les étapes cette fois.");
    }
    setEtat("valide");
  }

  function refuser() {
    if (!proposition) return;
    ecarterSeances([...seances.map((s) => s.titre), ...sansPlace], proposition.date_debut, proposition.date_fin);
    terminer("ecarte", "Vous pouvez toujours ajouter vos séances vous-même, plus bas.");
  }

  return (
    <section aria-labelledby="titre-proposition" className="rounded-3xl bg-sable p-5 text-indigo-900 sm:p-7">
      <div className="flex items-center gap-4">
        <Eureka className="w-20 sm:w-28" />
        <div>
          <h2 className="text-2xl font-bold sm:text-3xl" id="titre-proposition">
            {seances.length ? "Une semaine toute prête" : "Il manque un moment libre"}
          </h2>
          {seances.length ? (
            <p className="mt-1 max-w-prose text-pretty">
              GradeTrack l’a préparée avec votre travail à rendre et vos résultats. Décochez ce que vous ne voulez pas.
            </p>
          ) : null}
        </div>
      </div>

      {proposition.creneaux_supposes && seances.length ? (
        <p className="mt-4 max-w-prose text-pretty">
          Vous n’avez pas indiqué vos moments libres : les séances sont le soir et le samedi matin. Pour changer,
          ajoutez-les dans « Quand je suis libre ».
        </p>
      ) : null}

      {seances.length ? (
        <ol className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {parJour(seances).map(([jour, liste]) => (
            <li key={jour}>
              <h3 className="mb-2 font-bold first-letter:uppercase">{jourLong(jour)}</h3>
              <ul className="space-y-2">
                {liste.map((s) => {
                  const gardee = !retirees.has(cle(s));
                  return (
                    <li key={cle(s)}>
                      <label
                        className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3.5 transition-colors ${
                          gardee ? "bg-white" : "bg-white/40"
                        }`}
                      >
                        <PastilleMatiere nom={s.matiere} />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words font-bold">{s.matiere}</span>
                          <span className="block tabular-nums">
                            {heure(s.heure_debut)} à {heure(s.heure_fin)}
                          </span>
                          <span className="block text-sm text-slate-800">{s.raison}</span>
                        </span>
                        <input
                          checked={gardee}
                          className="mt-1 h-6 w-6 shrink-0 accent-indigo-900"
                          disabled={etat === "envoi"}
                          onChange={() => basculer(s)}
                          type="checkbox"
                        />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      ) : null}

      {sansPlace.length ? (
        <div className="mt-5 rounded-2xl bg-white p-4">
          <p className="font-bold">Aucun moment libre avant la date pour :</p>
          <ul className="mt-1 list-disc pl-5">
            {sansPlace.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {erreur ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-red-900" role="alert">
          {erreur}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {seances.length ? (
          <button
            className={boutonPrincipal}
            disabled={etat === "envoi" || gardees.length === 0}
            onClick={() => void valider()}
            type="button"
          >
            <CalendarCheck aria-hidden="true" className="h-4 w-4" />
            {etat === "envoi"
              ? "Enregistrement…"
              : gardees.length === 1
                ? "Valider ma séance"
                : `Valider mes ${gardees.length} séances`}
          </button>
        ) : null}
        <button className={boutonNeutre} disabled={etat === "envoi"} onClick={refuser} type="button">
          Pas cette fois
        </button>
      </div>
      {seances.length ? (
        <p className="mt-3 max-w-prose text-pretty text-sm">
          Après validation, Eureka écrit les étapes. Elle reçoit les matières, les durées et le travail à faire, jamais
          vos notes. Cela compte pour une de vos 20 demandes du jour.
        </p>
      ) : null}
    </section>
  );
}
