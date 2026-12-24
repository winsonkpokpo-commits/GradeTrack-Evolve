"use client";

import { useCallback, useEffect, useState } from "react";
import { Target, Trash2 } from "lucide-react";

import { BarreLecture, BoutonEcouter, enLecture, useSuivreLecture } from "@/components/carnet/lecteur-audio";
import { boutonAction, petitAction, petitDanger, petitNeutre } from "@/components/ui/boutons";
import { ReviewSession } from "@/components/revision/review-session";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import {
  creerFiche,
  fetchFiches,
  fetchPointsFaibles,
  lancerEntrainement,
  supprimerFiche,
  type Fiche,
  type PointFaible,
  type QuestionQuiz,
} from "@/lib/api/etude";
import { useLecture, type Morceau } from "@/lib/audio/use-lecture";
import { sansMarques } from "@/lib/texte/riche";

const champ =
  "w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

export type BrouillonFiche = { recto: string; verso: string; passage_id: string | null };

function BadgeIa() {
  return (
    <span className="ml-2 rounded-full bg-indigo-50 px-1.5 py-0.5 align-middle text-xs font-semibold text-indigo-700" title="Créée par Eureka à partir de vos sources">
      Eureka
    </span>
  );
}

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

/** Date du jour au Bénin (AAAA-MM-JJ), comme `date_benin()` en base. */
export function dateBenin(maintenant: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Porto-Novo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(maintenant);
}

/** La question, le temps de chercher, puis la réponse. */
const TEMPS_DE_REFLEXION = 4000;
const morceauxFiches = (fiches: Fiche[]): Morceau[] =>
  fiches.flatMap((f, n) => [
    { cle: `${f.id}-recto`, titre: `Fiche ${n + 1}, question`, texte: f.recto, silence: TEMPS_DE_REFLEXION },
    { cle: `${f.id}-verso`, titre: `Fiche ${n + 1}, réponse`, texte: `Réponse. ${f.verso}`, silence: 1500 },
  ]);

function libelleProchaine(date: string): string {
  if (date <= dateBenin()) return "à réviser aujourd’hui";
  const [annee, mois, jour] = date.split("-");
  return `prochaine révision le ${jour}/${mois}/${annee}`;
}

export function FichesPanel({
  actualisation = 0,
  carnetId,
  brouillon,
  onBrouillonUtilise,
  onRelire,
  onEntrainement,
}: {
  /** Change quand des fiches ont été créées ailleurs (IA, quiz) : recharge la liste. */
  actualisation?: number;
  carnetId: string;
  brouillon?: BrouillonFiche | null;
  onBrouillonUtilise?: () => void;
  /** Ouvre un passage dans l'onglet Sources. */
  onRelire?: (sourceId: string, passageId: string) => void;
  /** Nouvelles questions de l'IA sur les points faibles, à poser dans l'onglet Quiz. */
  onEntrainement?: (questions: QuestionQuiz[]) => void;
}) {
  const [fiches, setFiches] = useState<Fiche[]>([]);
  const [pointsFaibles, setPointsFaibles] = useState<PointFaible[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recto, setRecto] = useState("");
  const [verso, setVerso] = useState("");
  const [passageId, setPassageId] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [revision, setRevision] = useState(false);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const [entrainement, setEntrainement] = useState<{ enCours: boolean; erreur: string | null }>({
    enCours: false,
    erreur: null,
  });

  const lecture = useLecture(morceauxFiches(fiches), `${carnetId}-${fiches.length}-${revision}`);
  const lu = lecture.actuel?.cle.replace(/-(?:recto|verso)$/, "") ?? null;
  const zone = useSuivreLecture(lu);

  async function sEntrainer() {
    if (!onEntrainement) return;
    setEntrainement({ enCours: true, erreur: null });
    try {
      const { questions } = await lancerEntrainement(carnetId);
      setEntrainement({ enCours: false, erreur: null });
      onEntrainement(questions);
    } catch (cause) {
      setEntrainement({ enCours: false, erreur: messageErreur(cause) });
    }
  }

  const charger = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    // Encart facultatif : son échec ne bloque pas la liste des fiches.
    fetchPointsFaibles(carnetId)
      .then(setPointsFaibles)
      .catch(() => setPointsFaibles([]));
    try {
      setFiches(await fetchFiches(carnetId));
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, [carnetId]);

  useEffect(() => {
    void charger();
  }, [charger, actualisation]);

  // Fiche préparée depuis un passage de source.
  useEffect(() => {
    if (!brouillon) return;
    setRecto(brouillon.recto);
    setVerso(brouillon.verso);
    setPassageId(brouillon.passage_id);
    onBrouillonUtilise?.();
  }, [brouillon, onBrouillonUtilise]);

  async function creer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try {
      const fiche = await creerFiche(carnetId, {
        recto: recto.trim(),
        verso: verso.trim(),
        ...(passageId ? { passage_id: passageId } : {}),
      });
      setFiches((actuelles) => [...actuelles, fiche]);
      setRecto("");
      setVerso("");
      setPassageId(null);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function retirer(ficheId: string) {
    setErreur(null);
    try {
      await supprimerFiche(carnetId, ficheId);
      setFiches((actuelles) => actuelles.filter((f) => f.id !== ficheId));
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setASupprimer(null);
    }
  }

  if (revision) {
    return (
      <div className="space-y-3">
        <button
          className={petitNeutre}
          onClick={() => {
            setRevision(false);
            void charger();
          }}
          type="button"
        >
          ← Retour aux fiches
        </button>
        <ReviewSession carnetId={carnetId} />
      </div>
    );
  }

  const aReviser = fiches.filter((f) => f.prochaine_revision <= dateBenin()).length;

  return (
    <div className="space-y-6" ref={zone}>
      {pointsFaibles.length > 0 ? (
        <section className="rounded-3xl bg-sable p-5 sm:p-7">
          <h2 className="text-2xl font-bold" id="titre-points-faibles">
            Points faibles
          </h2>
          <p className="mt-1 text-sm text-slate-800">
            Les fiches que vous ratez le plus souvent. Relire le passage du cours aide à les retenir.
          </p>
          <ul className="mt-3 space-y-2">
            {pointsFaibles.map((point) => (
              <li className="rounded-xl bg-white p-3 text-sm text-slate-800" key={point.fiche_id}>
                <p className="font-medium" id={`point-faible-${point.fiche_id}`}>
                  <TexteEnLigne texte={point.recto} />
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  Ratée {point.nb_echecs} fois sur {point.nb_revisions} révision{point.nb_revisions > 1 ? "s" : ""}
                </p>
                {point.source_id && point.passage_id && onRelire ? (
                  <button
                    // Nom distinct par fiche : texte visible, puis la question concernée.
                    aria-labelledby={`relire-${point.fiche_id} point-faible-${point.fiche_id}`}
                    className={`mt-2 ${petitAction}`}
                    id={`relire-${point.fiche_id}`}
                    onClick={() => onRelire(point.source_id as string, point.passage_id as string)}
                    type="button"
                  >
                    Relire le passage{point.source_titre ? ` (${point.source_titre})` : ""}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {onEntrainement ? (
            <div className="mt-4">
              <button
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                disabled={entrainement.enCours}
                onClick={() => void sEntrainer()}
                type="button"
              >
                <Target className="h-4 w-4" aria-hidden="true" />
                {entrainement.enCours ? "Eureka prépare vos questions…" : "M’entraîner sur ces points avec Eureka"}
              </button>
              {entrainement.erreur ? (
                <p className="mt-2 text-xs text-red-800" role="alert">
                  {entrainement.erreur}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
      <form
        aria-labelledby="titre-nouvelle-fiche"
        className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
        onSubmit={(event) => void creer(event)}
      >
        <h2 className="text-2xl font-bold" id="titre-nouvelle-fiche">
          Nouvelle fiche
        </h2>
        {passageId ? (
          <p className="mt-1 text-xs text-indigo-700">Fiche liée au passage choisi dans vos sources.</p>
        ) : null}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Question (recto)</span>
            <textarea
              className={`${champ} min-h-24`}
              maxLength={1000}
              onChange={(event) => setRecto(event.target.value)}
              placeholder="Exemple : que dit la loi d’Ohm ?"
              required
              value={recto}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Réponse (verso)</span>
            <textarea
              className={`${champ} min-h-24`}
              maxLength={2000}
              onChange={(event) => setVerso(event.target.value)}
              placeholder="Exemple : U = R × I"
              required
              value={verso}
            />
          </label>
        </div>
        {erreur ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
            {erreur}
          </p>
        ) : null}
        <button
          className="mt-3 min-h-11 rounded-xl bg-indigo-900 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          disabled={envoi || !recto.trim() || !verso.trim()}
          type="submit"
        >
          Ajouter la fiche
        </button>
      </form>

      <section aria-labelledby="titre-fiches" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-2xl font-bold" id="titre-fiches">
            Fiches ({fiches.length})
          </h2>
          <BoutonEcouter className={boutonAction} lecture={lecture} sujet="les fiches" />
          <button
            className="min-h-11 rounded-xl bg-indigo-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            disabled={aReviser === 0}
            onClick={() => setRevision(true)}
            type="button"
          >
            Réviser ce carnet ({aReviser})
          </button>
        </div>
        {chargement ? (
          <p className="mt-2 text-sm text-slate-700" role="status">Chargement des fiches…</p>
        ) : fiches.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">
            Pas encore de fiche. Écrivez une question et sa réponse, ou créez-en une depuis un passage de vos sources.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {fiches.map((fiche) => (
              <li
                aria-current={lu === fiche.id || undefined}
                className={`flex items-start justify-between gap-3 rounded-2xl p-4 ${enLecture(lu === fiche.id)}`}
                data-lu={fiche.id}
                key={fiche.id}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    <TexteEnLigne texte={fiche.recto} />
                    {fiche.origine === "ia" ? <BadgeIa /> : null}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-sm text-slate-700">{sansMarques(fiche.verso)}</p>
                  <p className="mt-1 text-sm text-slate-700">
                    Boîte {fiche.boite} sur 5, {libelleProchaine(fiche.prochaine_revision)}
                  </p>
                </div>
                {aSupprimer === fiche.id ? (
                  <span className="flex shrink-0 items-center gap-2 text-sm">
                    <button className={petitDanger} onClick={() => void retirer(fiche.id)} type="button">
                      Confirmer
                    </button>
                    <button className={petitNeutre} onClick={() => setASupprimer(null)} type="button">
                      Annuler
                    </button>
                  </span>
                ) : (
                  <button
                    aria-label={`Supprimer la fiche ${sansMarques(fiche.recto)}`}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-indigo-50 hover:text-red-800"
                    onClick={() => setASupprimer(fiche.id)}
                    type="button"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <BarreLecture lecture={lecture} />
    </div>
  );
}
