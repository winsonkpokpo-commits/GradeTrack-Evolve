"use client";

import { useState } from "react";
import { BookOpenText, Footprints, Network, ScrollText, Sparkles } from "lucide-react";

import { CarteMentale } from "@/components/carnet/carte-mentale";
import { BarreLecture, BoutonEcouter, enLecture, useSuivreLecture } from "@/components/carnet/lecteur-audio";
import { LeconPanel } from "@/components/carnet/lecon-panel";
import { boutonClair, boutonPrincipal, petitAction, petitNeutre } from "@/components/ui/boutons";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import type { SourceCarnet } from "@/lib/api/carnets";
import type { CarteMentale as Carte, GuideCours, LeconCours } from "@/lib/api/etude";
import { taireLecture, useLecture, type Morceau } from "@/lib/audio/use-lecture";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

/** Le guide dans l'ordre où il se lit ; chaque partie est annoncée une fois. */
function morceauxGuide(t: Traducteur, guide: GuideCours | undefined): Morceau[] {
  if (!guide) return [];
  return [
    { cle: "resume", titre: t("En bref"), texte: guide.resume, silence: 800 },
    ...guide.points.map((p, n) => ({
      cle: `point-${n}`,
      titre: t("Point clé {0}", n + 1),
      texte: `${n === 0 ? "Points clés. " : ""}${p.texte}`,
      silence: 800,
    })),
    ...guide.termes.map((mot, n) => ({
      cle: `terme-${n}`,
      titre: mot.terme,
      texte: `${n === 0 ? "Mots à connaître. " : ""}${mot.terme} : ${mot.definition}`,
      silence: 800,
    })),
  ];
}

const VUES = [
  { id: "resume", label: "Résumé", icone: ScrollText },
  { id: "pas", label: "Pas à pas", icone: Footprints },
  { id: "carte", label: "Carte", icone: Network },
] as const;

/** L'essentiel de chaque cours, préparé par l'IA : l'élève lit et appuie, il n'a rien à saisir. */
export function GuidePanel({
  sources,
  guides,
  cartes,
  lecons,
  occupe,
  onPreparer,
  onDessiner,
  onLecon,
  onLeconFaite,
  onPassage,
  onQuestion,
  onAjouter,
}: {
  sources: SourceCarnet[];
  guides: GuideCours[];
  cartes: Carte[];
  lecons: LeconCours[];
  occupe: boolean;
  onPreparer: (source: SourceCarnet) => void;
  onDessiner: (source: SourceCarnet) => void;
  onLecon: (source: SourceCarnet) => void;
  onLeconFaite: (sourceId: string, bonnes: number) => Promise<void>;
  onPassage: (sourceId: string, passageId: string) => void;
  onQuestion: (question: string) => void;
  onAjouter: () => void;
}) {
  const t = useT();
  // Un lien sans note n'a pas de texte à lire.
  const cours = sources.filter((s) => s.nb_caracteres > 0);
  const [vue, setVue] = useState<(typeof VUES)[number]["id"]>("resume");
  const [choix, setChoix] = useState<string | null>(null);
  const actuel =
    cours.find((s) => s.id === choix) ?? cours.find((s) => guides.some((g) => g.source_id === s.id)) ?? cours[0];

  const guide = guides.find((g) => g.source_id === actuel?.id);
  const carte = cartes.find((c) => c.source_id === actuel?.id);
  const lecture = useLecture(morceauxGuide(t, guide), guide?.source_id ?? "");
  const lu = lecture.actuel?.cle ?? null;
  const zone = useSuivreLecture(lu);

  if (!actuel) {
    return (
      <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <h2 className="text-2xl font-bold">{t("L’essentiel")}</h2>
        <p className="mt-2 max-w-prose">
          {t("Ajoutez un cours : Eureka en tire un résumé, les points clés et les mots à connaître.")}
        </p>
        <button className={`mt-4 ${boutonPrincipal}`} onClick={onAjouter} type="button">
          {t("Ajouter un cours")}
        </button>
      </section>
    );
  }
  const passage = (id: string | null, sujet: string) =>
    id ? (
      <button
        aria-label={t("Voir dans le cours : {0}", sujet)}
        className={`shrink-0 ${petitAction}`}
        onClick={() => onPassage(actuel.id, id)}
        type="button"
      >
        <BookOpenText aria-hidden="true" className="h-3.5 w-3.5" />
        {t("Voir")}
      </button>
    ) : null;

  return (
    <div className="space-y-4" ref={zone}>
      {cours.length > 1 ? (
        <div aria-label={t("Choisir un cours")} className="flex flex-wrap gap-2" role="group">
          {cours.map((source) => (
            <button
              aria-pressed={source.id === actuel.id}
              className="min-h-11 max-w-full truncate rounded-xl bg-indigo-50 px-4 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 aria-pressed:bg-indigo-900 aria-pressed:text-white"
              key={source.id}
              onClick={() => setChoix(source.id)}
              type="button"
            >
              {source.titre}
            </button>
          ))}
        </div>
      ) : null}

      <div aria-label={t("Présentation")} className="flex w-fit gap-1 rounded-2xl bg-indigo-50 p-1.5" role="group">
        {VUES.map(({ id, label, icone: Icone }) => (
          <button
            aria-pressed={vue === id}
            className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 sm:gap-2 sm:px-4 sm:text-base aria-pressed:bg-indigo-900 aria-pressed:text-white"
            key={id}
            onClick={() => {
              // Les commandes de lecture sont dans le résumé : la voix ne continue pas sans elles.
              if (id !== vue) taireLecture();
              setVue(id);
            }}
            type="button"
          >
            <Icone aria-hidden="true" className="h-4 w-4 shrink-0" />
            {t(label)}</button>
        ))}
      </div>

      {vue === "pas" ? (
        <LeconPanel
          key={actuel.id}
          lecon={lecons.find((l) => l.source_id === actuel.id)}
          occupe={occupe}
          onFaite={(bonnes) => onLeconFaite(actuel.id, bonnes)}
          onPreparer={() => onLecon(actuel)}
          titre={actuel.titre}
        />
      ) : vue === "carte" ? (
        carte ? (
          <CarteMentale
            carte={carte}
            key={actuel.id}
            occupe={occupe}
            onPassage={(id) => onPassage(actuel.id, id)}
            onQuestion={onQuestion}
            onRefaire={() => onDessiner(actuel)}
            titre={actuel.titre}
          />
        ) : (
          <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
            <h2 className="break-words text-2xl font-bold">{actuel.titre}</h2>
            <p className="mt-2 max-w-prose">
              {t("Eureka lit ce cours et relie ses idées sur une carte. Vous appuyez sur une notion pour la voir expliquée.")}
            </p>
            <button className={`mt-4 ${boutonPrincipal}`} disabled={occupe} onClick={() => onDessiner(actuel)} type="button">
              <Network aria-hidden="true" className="h-4 w-4" />
              {occupe ? t("Préparation en cours…") : t("Dessiner la carte")}
            </button>
          </section>
        )
      ) : guide ? (
        <>
          <section
            aria-labelledby="titre-en-bref"
            className="scroll-mb-44 scroll-mt-28 rounded-3xl bg-indigo-900 p-5 text-white sm:p-7"
            data-lu="resume"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="min-w-0 break-words text-2xl font-bold" id="titre-en-bref">
                {t("{0} en bref", actuel.titre)}
              </h2>
              <BoutonEcouter className={boutonClair} lecture={lecture} sujet={t("l’essentiel")} />
            </div>
            <p className="mt-3 max-w-prose whitespace-pre-line text-lg leading-8"><TexteEnLigne texte={guide.resume} /></p>
            {guide.partiel ? (
              <p className="mt-3 text-sm text-indigo-100">
                {t("Ce cours est long : Eureka en a lu des extraits, répartis du début à la fin.")}
              </p>
            ) : null}
          </section>

          {guide.questions.length > 0 ? (
            <section aria-labelledby="titre-questions-guide" className="rounded-3xl bg-sauge p-5 sm:p-7">
              <h2 className="text-2xl font-bold" id="titre-questions-guide">
                {t("Pour mieux comprendre")}
              </h2>
              <p className="mt-1">{t("Appuyez sur une question, la réponse vient de votre cours.")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {guide.questions.map((question) => (
                  <button
                    className="min-h-11 rounded-2xl bg-white px-4 py-2 text-left font-semibold text-indigo-900 hover:bg-indigo-50"
                    key={question}
                    onClick={() => onQuestion(question)}
                    type="button"
                  >
                    <TexteEnLigne texte={question} />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <section aria-labelledby="titre-points" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
              <h2 className="text-2xl font-bold" id="titre-points">
                {t("Points clés")}
              </h2>
              <ol className="mt-3 space-y-2">
                {guide.points.map((point, n) => (
                  <li
                    aria-current={lu === `point-${n}` || undefined}
                    className={`flex items-start gap-3 rounded-2xl p-3 ${enLecture(lu === `point-${n}`)}`}
                    data-lu={`point-${n}`}
                    key={n}
                  >
                    <span
                      aria-hidden="true"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-900 text-sm font-bold text-white"
                    >
                      {n + 1}
                    </span>
                    <p className="min-w-0 flex-1 break-words pt-0.5 leading-7"><TexteEnLigne texte={point.texte} /></p>
                    {passage(point.passage_id, point.texte)}
                  </li>
                ))}
              </ol>
            </section>
            {guide.termes.length > 0 ? (
              <section aria-labelledby="titre-termes" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
                <h2 className="text-2xl font-bold" id="titre-termes">
                  {t("Mots à connaître")}
                </h2>
                <dl className="mt-3 space-y-2">
                  {guide.termes.map((terme, n) => (
                    <div
                      className={`flex items-start gap-3 rounded-2xl p-3 ${enLecture(lu === `terme-${n}`)}`}
                      data-lu={`terme-${n}`}
                      key={terme.terme}
                    >
                      <div className="min-w-0 flex-1 break-words leading-7">
                        <dt className="font-bold"><TexteEnLigne texte={terme.terme} /></dt>
                        <dd><TexteEnLigne texte={terme.definition} /></dd>
                      </div>
                      {passage(terme.passage_id, terme.terme)}
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <p>{t("Eureka est une IA et peut se tromper : votre cours fait foi.")}</p>
            <button className={petitNeutre} disabled={occupe} onClick={() => onPreparer(actuel)} type="button">
              {t("Refaire")}
            </button>
          </div>
          <BarreLecture lecture={lecture} />
        </>
      ) : (
        <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
          <h2 className="break-words text-2xl font-bold">{actuel.titre}</h2>
          <p className="mt-2 max-w-prose">
            {t("Eureka lit ce cours et en tire un résumé, les points clés, les mots à connaître et des questions.")}
          </p>
          <button
            className={`mt-4 ${boutonPrincipal}`}
            disabled={occupe}
            onClick={() => onPreparer(actuel)}
            type="button"
          >
            <Sparkles aria-hidden="true" className="h-4 w-4" />
            {occupe ? t("Préparation en cours…") : t("Préparer l’essentiel")}
          </button>
        </section>
      )}
    </div>
  );
}
