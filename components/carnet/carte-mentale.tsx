"use client";

import { useId, useState, type CSSProperties } from "react";
import { BookOpenText, ChevronDown, MessageCircleQuestion } from "lucide-react";

import styles from "@/components/carnet/carte-mentale.module.css";
import { petitAction, petitNeutre } from "@/components/ui/boutons";
import { FormuleSeule, TexteEnLigne } from "@/components/ui/texte-riche";
import type { BrancheCarte, CarteMentale as Carte, NotionCarte } from "@/lib/api/etude";
import { sansMarques } from "@/lib/texte/riche";
import { useT } from "@/lib/langue/contexte";

/** Une couleur par branche, toutes lisibles avec du texte blanc. */
const COULEURS = ["#1d4ed8", "#047857", "#be123c", "#6d28d9", "#b45309", "#0f766e"];
const trait = (couleur: string) => ({ "--lien": couleur }) as CSSProperties;

type Actions = { onPassage: (passageId: string) => void; onQuestion: (question: string) => void };

function Notion({ notion, onPassage, onQuestion }: { notion: NotionCarte } & Actions) {
  const t = useT();
  const [ouverte, setOuverte] = useState(false);
  const id = useId();
  const titre = sansMarques(notion.titre);
  return (
    <li className={styles.enfant}>
      <div className={`${styles.texte} overflow-hidden rounded-2xl bg-white`}>
        <button
          aria-controls={id}
          aria-expanded={ouverte}
          className="flex min-h-11 w-full items-center gap-2 rounded-2xl px-3 py-2 text-left font-semibold text-slate-900 hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
          onClick={() => setOuverte((o) => !o)}
          type="button"
        >
          <span className="min-w-0 flex-1 break-words">
            <TexteEnLigne texte={notion.titre} />
          </span>
          <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${ouverte ? "rotate-180" : ""}`} />
        </button>
        {notion.formule ? (
          <div className="mx-2 mb-2 rounded-xl bg-indigo-50 px-2 text-center text-lg text-indigo-900">
            <FormuleSeule bloc latex={notion.formule} />
          </div>
        ) : null}
        <div className="px-3 pb-3" hidden={!ouverte} id={id}>
          <p className="break-words leading-8 text-slate-800">
            <TexteEnLigne texte={notion.explication} />
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {notion.passage_id ? (
              <button aria-label={t("Voir dans le cours : {0}", titre)} className={petitAction} onClick={() => onPassage(notion.passage_id!)} type="button">
                <BookOpenText aria-hidden="true" className="h-3.5 w-3.5" />
                {t("Voir")}
              </button>
            ) : null}
            <button
              aria-label={t("Demander plus sur : {0}", titre)}
              className={petitAction}
              onClick={() => onQuestion(t("Explique-moi « {0} » avec un exemple.", titre))}
              type="button"
            >
              <MessageCircleQuestion aria-hidden="true" className="h-3.5 w-3.5" />
              {t("Demander")}
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

function Cote({ branches, debut, className, ...actions }: { branches: BrancheCarte[]; debut: number; className: string } & Actions) {
  return (
    <ol className={`${styles.cote} ${className}`} start={debut + 1}>
      {branches.map((branche, n) => {
        const couleur = COULEURS[(debut + n) % COULEURS.length];
        return (
          <li className={styles.enfant} key={n}>
            <div className={styles.branche}>
              <h3
                className={`${styles.texte} flex min-h-11 items-center break-words rounded-2xl px-4 py-2 font-bold text-white`}
                style={{ backgroundColor: couleur }}
              >
                <span className="min-w-0">
                  <TexteEnLigne texte={branche.titre} />
                </span>
              </h3>
              <ul className={styles.enfants} style={trait(couleur)}>
                {branche.notions.map((notion, i) => (
                  <Notion key={i} notion={notion} {...actions} />
                ))}
              </ul>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Le cours d'un coup d'œil : le sujet, ses branches, et une explication sous chaque notion. */
export function CarteMentale({
  carte,
  titre,
  occupe,
  onRefaire,
  onPassage,
  onQuestion,
}: { carte: Carte; titre: string; occupe: boolean; onRefaire: () => void } & Actions) {
  const t = useT();
  const moitie = Math.ceil(carte.branches.length / 2);
  return (
    <>
      <section aria-labelledby="titre-carte" className="rounded-3xl bg-indigo-50 p-4 sm:p-7">
        <p className="mb-4 text-slate-700">{t("Appuyez sur une notion pour la voir expliquée.")}</p>
        <div className={styles.carte} style={trait("#64748b")}>
          <h2 className={`${styles.centre} break-words rounded-3xl bg-indigo-900 p-4 text-xl font-bold text-white lg:text-center`} id="titre-carte">
            {titre}
          </h2>
          <Cote branches={carte.branches.slice(0, moitie)} className={styles.gauche} debut={0} onPassage={onPassage} onQuestion={onQuestion} />
          <Cote branches={carte.branches.slice(moitie)} className={styles.droite} debut={moitie} onPassage={onPassage} onQuestion={onQuestion} />
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p>
          {t("{0}Eureka est une IA et peut se tromper : votre cours fait foi.", carte.partiel ? t("Ce cours est long : Eureka en a lu des extraits. ") : "")}
        </p>
        <button className={petitNeutre} disabled={occupe} onClick={onRefaire} type="button">
          {t("Refaire la carte")}
        </button>
      </div>
    </>
  );
}
