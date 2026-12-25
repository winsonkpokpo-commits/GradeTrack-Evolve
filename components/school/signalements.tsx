"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Flag } from "lucide-react";

import { fetchSignalements, traiterSignalement, type Signalement } from "@/lib/api/messagerie";
import { quand } from "@/lib/suivi/nouveautes";
import { useT } from "@/lib/langue/contexte";

/** Messages signalés par un parent ou un professeur. Rien ne s'affiche quand il n'y en a pas. */
export function Signalements() {
  const t = useT();
  const [liste, setListe] = useState<Signalement[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    fetchSignalements()
      .then((l) => actif && setListe(l))
      .catch(() => actif && setErreur(t("Les messages signalés n’ont pas pu être chargés. Actualisez la page.")));
    return () => {
      actif = false;
    };
  }, [t]);

  async function traiter(id: string) {
    setEnvoi(id);
    setErreur(null);
    try {
      await traiterSignalement(id);
      setListe((l) => l.map((s) => (s.id === id ? { ...s, traite_le: new Date().toISOString() } : s)));
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue."));
    } finally {
      setEnvoi(null);
    }
  }

  const alerte = erreur ? (
    <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
      {t(erreur)}</p>
  ) : null;
  if (liste.length === 0) return alerte;

  const aTraiter = liste.filter((s) => !s.traite_le);
  const traites = liste.filter((s) => s.traite_le);
  const cartes = (lignes: Signalement[]) => (
    <ul className="grid gap-3 lg:grid-cols-2">
      {lignes.map((s) => {
        const auteur = (prof: boolean) => (prof ? s.professeur || t("Professeur") : s.parent || t("Parent"));
        return (
          <li
            className={`space-y-3 rounded-2xl p-4 text-sm text-slate-900 ${s.traite_le ? "bg-sauge" : "bg-terre"}`}
            key={s.id}
          >
            <p>
              <span className="block font-semibold">
                {t("{0} et {1}", s.professeur || t("Professeur"), s.parent || t("Parent"))}
              </span>
              {t("Au sujet de {0}, {1}. Signalé {2}.", s.eleve || t("l’élève"), s.etablissement, quand(s.signale_le, undefined, t))}
            </p>
            {s.avant.length ? (
              <details>
                <summary className="min-h-11 cursor-pointer py-2.5 font-semibold">{t("Voir ce qui précède")}</summary>
                <ul className="space-y-1">
                  {s.avant.map((a, i) => (
                    <li className="whitespace-pre-line break-words" key={i}>
                      <strong>{auteur(a.du_professeur)} :</strong> {a.texte}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <blockquote className="whitespace-pre-line break-words rounded-xl border border-slate-300 bg-white p-3 text-base">
              <span className="block text-sm font-semibold">{t("{0} a écrit :", auteur(s.du_professeur))}</span>
              {s.texte}
            </blockquote>
            {s.traite_le ? (
              <p className="flex items-center gap-1 font-semibold text-emerald-800">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                {t("Traité {0}", quand(s.traite_le, undefined, t))}
              </p>
            ) : (
              <button
                className="min-h-11 rounded-xl bg-indigo-900 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                disabled={envoi !== null}
                onClick={() => void traiter(s.id)}
                type="button"
              >
                {envoi === s.id ? t("Enregistrement…") : t("Marquer comme traité")}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <Flag aria-hidden="true" className="shrink-0 h-5 w-5 text-red-800" />
        {t("Messages signalés{0}", aTraiter.length ? ` (${aTraiter.length})` : "")}
      </h2>
      {alerte}
      {aTraiter.length ? cartes(aTraiter) : <p className="text-sm text-slate-700">{t("Tout est traité.")}</p>}
      {traites.length ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">
            {t("Déjà traités ({0})", traites.length)}
          </summary>
          {cartes(traites)}
        </details>
      ) : null}
    </section>
  );
}
