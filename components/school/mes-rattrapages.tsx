"use client";

import { useEffect, useRef, useState } from "react";
import { Trophy } from "lucide-react";

import { annoncerTravailFait } from "@/components/school/a-faire";
import { PasAPas } from "@/components/school/pas-a-pas";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import { fetchMesRattrapages, ouvrirRattrapage, rendreRattrapage, type EtapeVue, type MonRattrapage } from "@/lib/api/rattrapage";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** Séances envoyées par les professeurs : chaque élève y trouve seulement ce qu'il a raté au quiz. */
export function MesRattrapages() {
  const t = useT();
  const [seances, setSeances] = useState<MonRattrapage[]>([]);
  const [ouverte, setOuverte] = useState<{ id: string; titre: string; etapes: EtapeVue[] } | null>(null);
  const [score, setScore] = useState<{ bonnes: number; total: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const titreScore = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let actif = true;
    fetchMesRattrapages()
      .then((liste) => actif && setSeances(liste))
      .catch(() => actif && setErreur(t("Les séances de rattrapage n’ont pas pu être chargées. Actualisez la page dans un instant.")));
    return () => {
      actif = false;
    };
  }, [t]);
  useEffect(() => {
    if (score) titreScore.current?.focus();
  }, [score]);

  async function agir(action: () => Promise<void>) {
    setOccupe(true);
    setErreur(null);
    try {
      await action();
    } catch (cause) {
      // Les réponses restent à l'écran : rien à refaire après une coupure.
      setErreur(message(t, cause));
    } finally {
      setOccupe(false);
    }
  }

  const alerte = erreur ? (
    <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="alert">
      {t(erreur)}</p>
  ) : null;
  if (seances.length === 0) return alerte;

  return (
    <section aria-labelledby="titre-rattrapages" className="space-y-4 rounded-3xl bg-indigo-50 p-5 sm:p-7">
      <div>
        <h2 className="scroll-mt-28 text-2xl font-bold" id="titre-rattrapages">{t("À reprendre, pas à pas")}</h2>
        <p>{ouverte ? <TexteEnLigne texte={ouverte.titre} /> : t("Seulement ce qui vous a posé problème au quiz.")}</p>
      </div>
      {score ? (
        <p className="flex items-center gap-3 rounded-2xl bg-sauge p-4 text-lg font-bold text-indigo-900 outline-none" ref={titreScore} tabIndex={-1}>
          <Trophy aria-hidden="true" className="h-8 w-8 shrink-0" />
          {t("Séance terminée : {0} sur {1} du premier coup.", score.bonnes, score.total)}
        </p>
      ) : null}
      {ouverte ? (
        <PasAPas
          envoi={occupe}
          etapes={ouverte.etapes}
          key={ouverte.id}
          onFini={(premiers) =>
            void agir(async () => {
              const rendu = await rendreRattrapage(ouverte.id, premiers);
              setSeances((l) => l.map((s) => (s.id === ouverte.id ? { ...s, ...rendu } : s)));
              setOuverte(null);
              setScore(rendu);
              annoncerTravailFait();
            })
          }
          onQuitter={() => setOuverte(null)}
        />
      ) : (
        <ul className="grid gap-3 sm:has-[li+li]:grid-cols-2">
          {seances.map((s) => (
            <li className="flex flex-col gap-3 rounded-2xl bg-white p-3.5" key={s.id}>
              <div className="flex items-start gap-3">
                <PastilleMatiere nom={s.matiere} />
                <p className="min-w-0 break-words text-sm">
                  <span className="block text-base font-semibold text-slate-900"><TexteEnLigne texte={s.titre} /></span>
                  <span className="text-slate-700">{t("{0}, {1} étape{2}", t(s.matiere), s.nb_etapes, s.nb_etapes > 1 ? "s" : "")}</span>
                </p>
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {s.bonnes === null || s.total === null ? t("À faire") : t("{0} sur {1}", s.bonnes, s.total)}
                </p>
                <button
                  aria-label={`${s.bonnes === null ? t("Commencer") : t("Refaire")} ${s.titre}`}
                  className={s.bonnes === null ? boutonPrincipal : boutonNeutre}
                  disabled={occupe}
                  onClick={() =>
                    void agir(async () => {
                      const lue = await ouvrirRattrapage(s.id);
                      setScore(null);
                      setOuverte(lue);
                    })
                  }
                  type="button"
                >
                  {s.bonnes === null ? t("Commencer") : t("Refaire")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {alerte}
    </section>
  );
}
