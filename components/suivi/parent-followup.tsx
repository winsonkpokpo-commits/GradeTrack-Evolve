"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Minus, TrendingDown, TrendingUp } from "lucide-react";

import { LienMessages } from "@/components/messagerie/lien-messages";
import { MesAbsences } from "@/components/school/mes-absences";
import { MesBulletins } from "@/components/school/mes-bulletins";
import { MesQuiz } from "@/components/school/mes-quiz";
import { MonCahier } from "@/components/school/mon-cahier";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { BilanEnfant } from "@/components/suivi/bilan-enfant";
import { AccueilPhoto } from "@/components/ui/accueil-photo";
import { Barres, GrandeMoyenne } from "@/components/ui/barres";
import { boutonPrincipal } from "@/components/ui/boutons";
import {
  fetchEnfantsSuivis,
  fetchNotesEnfant,
  type EnfantSuivi,
  type NoteEnfant,
} from "@/lib/api/suivi";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";
import type { Traducteur } from "@/lib/langue/traduire";
import { nomMatiere, resumeSuivi, SEUIL_MOYENNE, type ResumeSuivi } from "@/lib/suivi/resume";

const formatDate = parLocale((locale) => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" }));
const format = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));

function dateCourte(t: Traducteur, date: string): string {
  return formatDate(t).format(new Date(`${date.slice(0, 10)}T00:00:00`));
}

function nomEnfant(t: Traducteur, enfant: EnfantSuivi): string {
  return [enfant.prenom, enfant.nom].filter(Boolean).join(" ") || t("Élève");
}

/** « La semaine d’Awa », « La semaine de Yanis ». */
function semaineDe(t: Traducteur, prenom: string): string {
  return /^[aeiou]/i.test(prenom.normalize("NFD")) ? t("La semaine d’{0}", prenom) : t("La semaine de {0}", prenom);
}

function Tendance({ ecart }: { ecart: number | null }) {
  const t = useT();
  if (ecart === null) return null;
  const stable = Math.abs(ecart) < 0.25;
  const Icone = stable ? Minus : ecart > 0 ? TrendingUp : TrendingDown;
  return (
    <p className={`mt-1 flex items-center gap-2 font-bold ${ecart > 0 || stable ? "text-sauge-clair" : "text-sable"}`}>
      <Icone className="h-5 w-5 shrink-0" aria-hidden="true" />
      {stable ? t("Stable") : t("{0} de {1}", ecart > 0 ? t("En hausse") : t("En baisse"), format(t).format(Math.abs(ecart)))}
    </p>
  );
}

/** L'essentiel en une phrase : ce qui va mal d'abord. */
function phrase(t: Traducteur, resume: ResumeSuivi): string {
  const faibles = resume.matieres.filter((m) => m.moyenne < SEUIL_MOYENNE);
  if (resume.matieres.length === 0) return t("Les résultats apparaîtront ici dès la première note.");
  if (faibles.length === 0) return t("Toutes les matières sont à {0} ou plus.", SEUIL_MOYENNE);
  if (faibles.length === 1) return t("{0} est sous la moyenne : {1}/20.", t(faibles[0].nom), format(t).format(faibles[0].moyenne));
  return t("{0} matières sont sous la moyenne, d’abord {1}.", faibles.length, t(faibles[0].nom));
}

export function ParentFollowup({ nouveautes }: { nouveautes?: ReactNode }) {
  const t = useT();
  const [enfants, setEnfants] = useState<EnfantSuivi[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [notes, setNotes] = useState<NoteEnfant[]>([]);
  // Élève dont les notes affichées ont été chargées : évite d'afficher « aucune note »
  // pendant le chargement ou les notes d'un autre enfant.
  const [notesDe, setNotesDe] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchEnfantsSuivis()
      .then((lignes) => {
        setEnfants(lignes);
        if (lignes[0]) setSelectedId(lignes[0].eleveId);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : t("Chargement impossible."));
      })
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    if (!selectedId) return;
    let actuel = true;
    setError(null);
    void fetchNotesEnfant(selectedId)
      .then((lignes) => {
        if (!actuel) return;
        setNotes(lignes);
        setNotesDe(selectedId);
      })
      .catch((cause) => {
        if (actuel) setError(cause instanceof Error ? cause.message : t("Chargement impossible."));
      });
    return () => {
      actuel = false;
    };
  }, [selectedId, t]);

  const selected = enfants.find((enfant) => enfant.eleveId === selectedId);
  const resume = useMemo(() => resumeSuivi(notes), [notes]);

  if (loading) {
    return (
      <>
        <h1 className="sr-only">{t("Suivi de mon enfant")}</h1>
        <div className="grid min-h-96 place-items-center rounded-3xl bg-indigo-900 p-5 text-white">
          <p role="status">{t("Chargement du suivi…")}</p>
        </div>
      </>
    );
  }

  if (enfants.length === 0) {
    return (
      <>
        <AccueilPhoto
          photo="biblio"
          texte={
            error ? undefined : (
              <p>
                {t("L’élève vous invite depuis son espace, puis accepte le lien. Ses notes et ses absences s’affichent alors ici.")}
              </p>
            )
          }
          titre="h1"
        >
          {error ? t("Suivi de mon enfant") : t("Aucun enfant lié")}
        </AccueilPhoto>
        {error ? <Alerte texte={t(error)} /> : null}
      </>
    );
  }

  const prenom = selected?.prenom || (selected ? nomEnfant(t, selected) : t("mon enfant"));
  const pret = notesDe === selectedId;

  return (
    <div className="space-y-4">
      {enfants.length > 1 ? (
        <div aria-label={t("Choisir l’enfant")} className="flex flex-wrap gap-2" role="group">
          {enfants.map((enfant) => (
            <button
              aria-pressed={enfant.eleveId === selectedId}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-indigo-50 px-5 font-bold text-indigo-900 transition-colors hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 aria-pressed:bg-indigo-900 aria-pressed:text-white"
              key={enfant.eleveId}
              onClick={() => setSelectedId(enfant.eleveId)}
              type="button"
            >
              {enfant.eleveId === selectedId ? <Check aria-hidden="true" className="h-4 w-4" /> : null}
              {enfant.prenom || nomEnfant(t, enfant)}
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <AccueilPhoto
          actions={<LienMessages href="/suivi/messages" texte={t("Écrire à un professeur")} />}
          photo="biblio"
          texte={pret ? <p>{phrase(t, resume)}</p> : null}
          titre="h1"
        >
          {semaineDe(t, prenom)}
        </AccueilPhoto>
        <section aria-labelledby="moyenne-enfant" className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
          <h2 className="text-2xl font-bold" id="moyenne-enfant">
            {t("Moyenne générale")}
          </h2>
          {error ? (
            <p className="mt-3" role="alert">
              {t(error)}
            </p>
          ) : !pret ? (
            <p className="mt-3" role="status">
              {t("Chargement des notes…")}
            </p>
          ) : resume.moyenneGenerale === null ? (
            <p className="mt-3 text-indigo-50">{t("Aucune note pour l’instant.")}</p>
          ) : (
            <>
              <div className="mt-2">
                <GrandeMoyenne valeur={resume.moyenneGenerale} />
              </div>
              <Tendance ecart={resume.tendance} />
              <div className="mt-6">
                <Barres
                  lignes={resume.matieres.map((m) => ({ cle: m.matiereId, nom: t(m.nom), valeur: m.moyenne }))}
                />
              </div>
            </>
          )}
        </section>
      </div>

      <BilanEnfant eleveId={selectedId} key={`bilan-${selectedId}`} />

      {/* Sans école, ces blocs sont vides et disparaissent. */}
      <div className="flex flex-col gap-4 empty:hidden lg:flex-row lg:items-start">
        <div className="min-w-0 space-y-4 empty:hidden lg:flex-[3]">
          {nouveautes}
          <MonCahier complet eleveId={selectedId} key={`cahier-${selectedId}`} />
        </div>
        <div className="min-w-0 space-y-4 empty:hidden lg:flex-[2]">
          <MesAbsences eleveId={selectedId} key={`absences-${selectedId}`} />
          <MesBulletins eleveId={selectedId} key={`bulletins-${selectedId}`} />
          <MesQuiz eleveId={selectedId} key={`quiz-${selectedId}`} />
        </div>
      </div>

      {pret && notes.length > 0 ? <ToutesLesNotes notes={notes} /> : null}
      {selected?.consentiLe ? (
        <p className="pt-2 text-sm text-slate-600">
          {t("{0} a accepté ce partage le {1}. Vous consultez, sans rien modifier.", prenom, dateCourte(t, selected.consentiLe))}
        </p>
      ) : null}
    </div>
  );
}

function Alerte({ texte }: { texte: string }) {
  return (
    <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800" role="alert">
      {texte}
    </p>
  );
}

const NOTES_VISIBLES = 6;

function ToutesLesNotes({ notes }: { notes: NoteEnfant[] }) {
  const t = useT();
  const [tout, setTout] = useState(false);
  return (
    <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
      <h2 className="text-2xl font-bold" id="toutes-les-notes">
        {t("Toutes les notes")}
      </h2>
      <ul aria-labelledby="toutes-les-notes" className="mt-4 grid gap-3 md:grid-cols-2">
        {(tout ? notes : notes.slice(0, NOTES_VISIBLES)).map((note) => (
          <li className="flex items-center gap-3 rounded-2xl bg-white p-4" key={note.id}>
            <PastilleMatiere nom={nomMatiere(note)} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t(nomMatiere(note))}</p>
              <p className="text-sm text-slate-700">
                <span className="inline-block first-letter:uppercase">{t(note.typeEvaluation)}</span>
                {t(", coefficient {0}, le {1}", format(t).format(note.coefficient), dateCourte(t, note.dateEvaluation))}
              </p>
              {note.commentaire ? <p className="break-words text-sm text-slate-700">{note.commentaire}</p> : null}
            </div>
            <p className="font-titre text-2xl font-bold tabular-nums">
              {format(t).format(note.valeur)}
              <span className="text-sm">/20</span>
            </p>
          </li>
        ))}
      </ul>
      {notes.length > NOTES_VISIBLES ? (
        <button aria-expanded={tout} className={`mt-4 ${boutonPrincipal}`} onClick={() => setTout((v) => !v)} type="button">
          {tout ? t("Voir moins de notes") : t("Voir les {0} notes", notes.length)}
        </button>
      ) : null}
    </section>
  );
}
