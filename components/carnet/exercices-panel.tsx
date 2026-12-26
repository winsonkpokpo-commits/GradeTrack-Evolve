"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpenText,
  Camera,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  CircleX,
  Lightbulb,
  PencilLine,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import { PhotosCours, photosPretes, texteDesPages, usePhotosCours } from "@/components/carnet/photos-cours";
import { boutonAction, boutonNeutre, boutonPrincipal, petitDanger, petitNeutre } from "@/components/ui/boutons";
import { Eureka } from "@/components/ui/personnages";
import { TexteEnLigne, TexteRiche } from "@/components/ui/texte-riche";
import { lirePhoto, type SourceCarnet } from "@/lib/api/carnets";
import {
  corrigerExercice,
  creerExercices,
  fetchExercices,
  noterExercice,
  supprimerExercice,
  type BilanExercice,
  type CorrectionExercice,
  type Exercice,
} from "@/lib/api/etude";
import { useT } from "@/lib/langue/contexte";

export const NIVEAUX: Record<Exercice["niveau"], string> = {
  bases: "Revoir les bases",
  consolider: "Consolider",
  approfondir: "Approfondir",
};

type Etat = { libelle: string; icone: LucideIcon; fond: string };
export const BILANS: Record<BilanExercice | "a_faire", Etat> = {
  a_faire: { libelle: "À faire", icone: PencilLine, fond: "bg-indigo-100" },
  reussi: { libelle: "Réussi", icone: CheckCircle2, fond: "bg-sauge" },
  a_refaire: { libelle: "À refaire", icone: RotateCcw, fond: "bg-sable" },
};
const VERDICTS: Record<CorrectionExercice["questions"][number]["verdict"], Etat> = {
  juste: { libelle: "Juste", icone: CheckCircle2, fond: "bg-sauge" },
  presque: { libelle: "Presque", icone: TriangleAlert, fond: "bg-sable" },
  faux: { libelle: "À reprendre", icone: CircleX, fond: "bg-red-100" },
  absente: { libelle: "Pas de réponse", icone: CircleDashed, fond: "bg-slate-200" },
};

const message = (cause: unknown) => (cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.");

export function Pastille({ etat: { libelle, icone: Icone, fond } }: { etat: Etat }) {
  const t = useT();
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold text-indigo-900 ${fond}`}>
      <Icone aria-hidden="true" className="h-4 w-4" />
      {t(libelle)}</span>
  );
}

function Erreur({ texte }: { texte: string | null }) {
  const t = useT();
  return texte ? (
    <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
      {t(texte)}</p>
  ) : null;
}

/** Une question : les indices s'ouvrent un par un, le corrigé quand l'élève le demande. */
export function Question({
  question,
  numero,
  remarque,
  onPassage,
}: {
  question: Omit<Exercice["questions"][number], "passage_id"> & { passage_id?: string | null };
  numero: number;
  remarque?: CorrectionExercice["questions"][number];
  /** Sans carnet, il n’y a pas de passage à montrer. */
  onPassage?: (passageId: string) => void;
}) {
  const t = useT();
  const [indices, setIndices] = useState(0);
  const [corrige, setCorrige] = useState(false);
  const reste = question.indices.length - indices;
  const passage = question.passage_id;
  return (
    <li className="rounded-3xl bg-indigo-50 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-900 font-bold text-white">
          {numero}
        </span>
        <div className="min-w-0 flex-1 pt-1 text-lg leading-8">
          <h3 className="sr-only">{t("Question {0}", numero)}</h3>
          <TexteRiche texte={question.enonce} />
        </div>
      </div>

      {remarque ? (
        <div className="mt-4 rounded-2xl bg-white p-4">
          <Pastille etat={VERDICTS[remarque.verdict]} />
          {remarque.remarque ? <div className="mt-2 leading-7"><TexteRiche texte={remarque.remarque} /></div> : null}
        </div>
      ) : null}

      <div aria-live="polite" className="space-y-2 empty:hidden [&>*:first-child]:mt-4">
        {question.indices.slice(0, indices).map((indice, n) => (
          <div className="rounded-2xl bg-sable p-4 leading-7" key={n}>
            <p className="flex items-center gap-1.5 font-bold">
              <Lightbulb aria-hidden="true" className="h-4 w-4" />
              {t("Indice {0}", n + 1)}
            </p>
            <TexteRiche texte={indice} />
          </div>
        ))}
        {corrige ? (
          <div className="rounded-2xl bg-sauge p-4 leading-7">
            <p className="font-bold">{t("Corrigé")}</p>
            <TexteRiche texte={question.corrige} />
            <p className="mt-3 rounded-xl bg-white p-3 font-bold">
              {t("Résultat :")} <TexteEnLigne texte={question.reponse} />
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {reste > 0 && !corrige ? (
          <button aria-label={t("Voir l’indice {0} de la question {1}", indices + 1, numero)} className={boutonAction} onClick={() => setIndices(indices + 1)} type="button">
            <Lightbulb aria-hidden="true" className="h-4 w-4" />
            {t("Indice {0} sur {1}", indices + 1, question.indices.length)}
          </button>
        ) : null}
        <button
          aria-expanded={corrige}
          aria-label={corrige ? t("Cacher le corrigé de la question {0}", numero) : t("Voir le corrigé de la question {0}", numero)}
          className={boutonNeutre}
          onClick={() => setCorrige(!corrige)}
          type="button"
        >
          {corrige ? t("Cacher le corrigé") : t("Voir le corrigé")}
        </button>
        {passage && onPassage ? (
          <button aria-label={t("Voir le cours de la question {0}", numero)} className={boutonNeutre} onClick={() => onPassage(passage)} type="button">
            <BookOpenText aria-hidden="true" className="h-4 w-4" />
            {t("Voir le cours")}
          </button>
        ) : null}
      </div>
    </li>
  );
}

function MaReponse({
  carnetId,
  exerciceId,
  onCorrection,
}: {
  carnetId: string;
  exerciceId: string;
  onCorrection: (correction: CorrectionExercice) => void;
}) {
  const t = useT();
  const photos = usePhotosCours((photo) => lirePhoto(carnetId, photo));
  const [ecrit, setEcrit] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const pretes = photos.pages.length === 0 ? Boolean(ecrit.trim()) : photosPretes(photos.pages);

  async function envoyer(event: React.FormEvent) {
    event.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try {
      const reponse = [texteDesPages(photos.pages), ecrit.trim()].filter(Boolean).join("\n\n");
      if (reponse.length > 12_000) throw new Error(t("Cette réponse est trop longue : gardez seulement l’exercice."));
      onCorrection(await corrigerExercice(exerciceId, reponse));
    } catch (cause) {
      setErreur(message(cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={(event) => void envoyer(event)}>
      <PhotosCours
        {...photos}
        consigne={t("Photographiez votre feuille, bien à plat. Eureka recopie ce que vous avez écrit.")}
        oubli={t("GradeTrack ne garde ni la photo ni votre réponse. Cadrez l’exercice, sans nom ni visage.")}
        quota={t("Chaque photo compte pour une de vos 20 demandes du jour à Eureka.")}
        relecture={t("Vérifiez qu’Eureka a bien lu votre réponse, et corrigez si besoin.")}
      />
      <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
        <span>{photos.pages.length ? t("Ajouter quelque chose (facultatif)") : t("Ou écrivez votre réponse")}</span>
        <textarea
          className="min-h-28 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 [field-sizing:content] placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          maxLength={12000}
          onChange={(event) => setEcrit(event.target.value)}
          placeholder={t("Question 1 : …")}
          value={ecrit}
        />
      </label>
      <Erreur texte={erreur} />
      <button className={boutonPrincipal} disabled={envoi || !pretes} type="submit">
        <Sparkles aria-hidden="true" className="h-4 w-4" />
        {envoi ? t("Eureka corrige…") : t("Corriger ma réponse")}
      </button>
    </form>
  );
}

function ExerciceOuvert({
  carnetId,
  exercice,
  onRetour,
  onBilan,
  onPassage,
}: {
  carnetId: string;
  exercice: Exercice;
  onRetour: () => void;
  onBilan: (bilan: BilanExercice) => void;
  onPassage: (passageId: string) => void;
}) {
  const t = useT();
  // Changer d'essai referme les indices, les corrigés et la correction.
  const [essai, setEssai] = useState(0);
  const [montrer, setMontrer] = useState(false);
  const [correction, setCorrection] = useState<CorrectionExercice | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const resultat = useRef<HTMLHeadingElement>(null);

  // L'écran vient de changer : la lecture reprend au titre, puis à la correction quand elle arrive.
  useEffect(() => titre.current?.focus(), [essai]);
  useEffect(() => {
    if (correction) resultat.current?.focus();
  }, [correction]);

  async function noter(bilan: BilanExercice) {
    setErreur(null);
    try {
      await noterExercice(exercice.id, bilan);
      onBilan(bilan);
    } catch (cause) {
      setErreur(message(cause));
    }
  }

  const justes = correction?.questions.filter((q) => q.verdict === "juste").length ?? 0;
  return (
    <div className="space-y-4">
      <button className={boutonNeutre} onClick={onRetour} type="button">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t("Tous les exercices")}
      </button>

      <section aria-labelledby="titre-exercice" className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        <h2 className="break-words text-2xl font-bold outline-none sm:text-3xl" id="titre-exercice" ref={titre} tabIndex={-1}>
          <TexteEnLigne texte={exercice.titre} />
        </h2>
        <div className="mt-3 max-w-prose text-lg leading-8"><TexteRiche texte={exercice.enonce} /></div>
        <p className="mt-4 text-indigo-100">{t("Prenez une feuille et cherchez d’abord sans indice.")}</p>
      </section>

      {correction ? (
        <section aria-labelledby="titre-correction" className="flex items-center gap-4 rounded-3xl bg-sauge p-5 sm:p-6">
          <Eureka className="w-14 shrink-0" petit />
          <div>
            <h2 className="text-2xl font-bold outline-none" id="titre-correction" ref={resultat} tabIndex={-1}>
              {t("{0} sur {1} juste{2}", justes, correction.questions.length, justes > 1 ? "s" : "")}
            </h2>
            <p>{t("Les remarques sont sous chaque question. Eureka est une IA et peut se tromper : votre cours fait foi.")}</p>
          </div>
        </section>
      ) : null}

      <ol className="space-y-4" key={essai}>
        {exercice.questions.map((question, n) => (
          <Question key={n} numero={n + 1} onPassage={onPassage} question={question} remarque={correction?.questions[n]} />
        ))}
      </ol>

      <section aria-labelledby="titre-fini" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <h2 className="text-2xl font-bold" id="titre-fini">{t("J’ai fini")}</h2>
        {montrer ? (
          <MaReponse
            carnetId={carnetId}
            exerciceId={exercice.id}
            onCorrection={(recue) => {
              setCorrection(recue);
              setMontrer(false);
              onBilan(recue.bilan);
            }}
          />
        ) : (
          <>
            <p className="mt-1 max-w-prose">
              {t("Comparez votre feuille au corrigé, ou montrez-la à Eureka : elle vous dit où ça bloque.")}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={boutonPrincipal} onClick={() => setMontrer(true)} type="button">
                <Camera aria-hidden="true" className="h-4 w-4" />
                {t("Montrer ma réponse")}
              </button>
              {(["reussi", "a_refaire"] as const).map((bilan) => {
                const { icone: Icone, libelle } = BILANS[bilan];
                return (
                  <button
                    aria-pressed={exercice.bilan === bilan}
                    className={`${boutonNeutre} aria-pressed:border-indigo-900 aria-pressed:bg-indigo-900 aria-pressed:text-white`}
                    key={bilan}
                    onClick={() => void noter(bilan)}
                    type="button"
                  >
                    <Icone aria-hidden="true" className="h-4 w-4" />
                    {t(libelle)}</button>
                );
              })}
              <button
                className={boutonNeutre}
                onClick={() => {
                  setCorrection(null);
                  setEssai(essai + 1);
                }}
                type="button"
              >
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                {t("Recommencer à zéro")}
              </button>
            </div>
          </>
        )}
        <div className="mt-3 empty:hidden"><Erreur texte={erreur} /></div>
      </section>
    </div>
  );
}

/** De vrais exercices tirés du cours, à faire sur une feuille. Une fois créés, ils se refont sans IA. */
export function ExercicesPanel({
  carnetId,
  sources,
  onPassage,
  onAjouter,
}: {
  carnetId: string;
  sources: SourceCarnet[];
  onPassage: (sourceId: string, passageId: string) => void;
  onAjouter: () => void;
}) {
  const t = useT();
  const cours = sources.filter((s) => s.nb_caracteres > 0);
  const [exercices, setExercices] = useState<Exercice[] | null>(null);
  const [choix, setChoix] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [creation, setCreation] = useState(false);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    fetchExercices(carnetId).then(
      (lus) => actif && setExercices(lus),
      (cause) => {
        if (!actif) return;
        setExercices([]);
        setErreur(message(cause));
      },
    );
    return () => {
      actif = false;
    };
  }, [carnetId]);

  if (cours.length === 0) {
    return (
      <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <h2 className="text-2xl font-bold">{t("Exercices")}</h2>
        <p className="mt-2 max-w-prose">{t("Ajoutez un cours : Eureka en tire de vrais exercices, avec des indices et un corrigé.")}</p>
        <button className={`mt-4 ${boutonPrincipal}`} onClick={onAjouter} type="button">
          {t("Ajouter un cours")}
        </button>
      </section>
    );
  }
  if (exercices === null) {
    return <p className="text-sm font-medium text-slate-700" role="status">{t("Chargement des exercices…")}</p>;
  }

  const actuel = exercices.find((e) => e.id === ouvert);
  if (actuel) {
    return (
      <ExerciceOuvert
        carnetId={carnetId}
        exercice={actuel}
        key={actuel.id}
        onBilan={(bilan) => setExercices((tous) => tous?.map((e) => (e.id === actuel.id ? { ...e, bilan } : e)) ?? null)}
        onPassage={(passageId) => onPassage(actuel.source_id, passageId)}
        onRetour={() => setOuvert(null)}
      />
    );
  }

  const source = cours.find((s) => s.id === choix) ?? cours[0];
  // Un cours supprimé emporte ses exercices.
  const visibles = exercices.filter((e) => e.source_id === source.id);

  async function creer() {
    setCreation(true);
    setErreur(null);
    try {
      const { exercices: nouveaux } = await creerExercices(carnetId, source.id);
      setExercices((tous) => [...nouveaux, ...(tous ?? [])]);
    } catch (cause) {
      setErreur(message(cause));
    } finally {
      setCreation(false);
    }
  }

  async function supprimer(id: string) {
    setErreur(null);
    try {
      await supprimerExercice(id);
      setExercices((tous) => tous?.filter((e) => e.id !== id) ?? null);
    } catch (cause) {
      setErreur(message(cause));
    } finally {
      setASupprimer(null);
    }
  }

  return (
    <div className="space-y-4">
      {cours.length > 1 ? (
        <div aria-label={t("Choisir un cours")} className="flex flex-wrap gap-2" role="group">
          {cours.map((s) => (
            <button
              aria-pressed={s.id === source.id}
              className="min-h-11 max-w-full truncate rounded-xl bg-indigo-50 px-4 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 aria-pressed:bg-indigo-900 aria-pressed:text-white"
              disabled={creation}
              key={s.id}
              onClick={() => setChoix(s.id)}
              type="button"
            >
              {s.titre}
            </button>
          ))}
        </div>
      ) : null}

      <section aria-labelledby="titre-exercices" className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        <h2 className="text-2xl font-bold sm:text-3xl" id="titre-exercices">{t("De vrais exercices, sur une feuille")}</h2>
        <p className="mt-2 max-w-prose text-indigo-100">
          {t("Eureka écrit des exercices à votre niveau, puis les refait sans regarder le corrigé. Si elle ne retrouve pas le résultat, ils ne vous sont pas proposés.")}
        </p>
        <button
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 font-semibold text-indigo-900 hover:bg-sauge focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60"
          disabled={creation}
          onClick={() => void creer()}
          type="button"
        >
          <Sparkles aria-hidden="true" className="h-4 w-4" />
          {creation ? t("Préparation en cours…") : t("Créer des exercices")}
        </button>
      </section>

      {creation ? (
        <p className="flex items-center gap-3 rounded-2xl bg-indigo-50 p-4" role="status">
          <Eureka active className="w-10" petit />
          {t("Eureka écrit les exercices, puis vérifie chaque corrigé. Cela peut prendre une minute.")}
        </p>
      ) : null}
      <Erreur texte={erreur} />

      {visibles.length > 0 ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {visibles.map((e) => (
            <li className="flex flex-col gap-3 rounded-3xl bg-indigo-50 p-4" key={e.id}>
              <button
                className="flex flex-1 items-start gap-3 rounded-2xl bg-white p-4 text-left hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                onClick={() => setOuvert(e.id)}
                type="button"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-lg font-bold"><TexteEnLigne texte={e.titre} /></span>
                  <span className="mt-1 block text-sm text-slate-700">
                    {t("{0} question{1}, niveau : {2}", e.questions.length, e.questions.length > 1 ? "s" : "", t(NIVEAUX[e.niveau]))}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="mt-1 h-5 w-5 shrink-0" />
              </button>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Pastille etat={BILANS[e.bilan ?? "a_faire"]} />
                {aSupprimer === e.id ? (
                  <span className="flex gap-2">
                    <button className={petitDanger} onClick={() => void supprimer(e.id)} type="button">{t("Confirmer")}</button>
                    <button className={petitNeutre} onClick={() => setASupprimer(null)} type="button">{t("Annuler")}</button>
                  </span>
                ) : (
                  <button
                    aria-label={t("Supprimer l’exercice {0}", e.titre)}
                    className="grid h-11 w-11 place-items-center rounded-xl text-slate-700 hover:bg-white hover:text-red-800"
                    onClick={() => setASupprimer(e.id)}
                    type="button"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : creation ? null : (
        <p className="rounded-2xl bg-indigo-50 p-4">{t("Pas encore d’exercice pour ce cours.")}</p>
      )}
    </div>
  );
}
