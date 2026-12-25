"use client";

import { useEffect, useState } from "react";
import { Layers2, Mountain, Sprout, type LucideIcon } from "lucide-react";

import { petitNeutre } from "@/components/ui/boutons";
import { choisirNiveau, fetchNiveau, type NiveauCarnet as Niveau, type NiveauTravail } from "@/lib/api/carnets";
import { useT } from "@/lib/langue/contexte";

const NIVEAUX: { valeur: NiveauTravail; libelle: string; detail: string; icone: LucideIcon; fond: string }[] = [
  { valeur: "bases", libelle: "Revoir les bases", detail: "Définitions et questions directes", icone: Sprout, fond: "bg-sauge" },
  { valeur: "consolider", libelle: "Consolider", detail: "Applications et erreurs fréquentes", icone: Layers2, fond: "bg-sable" },
  { valeur: "approfondir", libelle: "Approfondir", detail: "Questions en plusieurs étapes", icone: Mountain, fond: "bg-indigo-200" },
];

/** Le niveau des prochaines fiches et des prochains quiz : proposé par des règles, l'élève a le dernier mot. */
export function NiveauCarnet({ carnetId, actualisation }: { carnetId: string; actualisation: string }) {
  const t = useT();
  const [niveau, setNiveau] = useState<Niveau | null>(null);
  const [envoi, setEnvoi] = useState<NiveauTravail | "auto" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  // Un quiz terminé peut changer le niveau : il est relu à chaque changement d'onglet.
  useEffect(() => {
    let actif = true;
    fetchNiveau(carnetId).then(
      (lu) => actif && setNiveau(lu),
      // Sans le niveau, le carnet reste utilisable.
      () => undefined,
    );
    return () => {
      actif = false;
    };
  }, [carnetId, actualisation]);

  async function choisir(valeur: NiveauTravail | null) {
    if (envoi) return;
    setEnvoi(valeur ?? "auto");
    setErreur(null);
    try {
      setNiveau(await choisirNiveau(carnetId, valeur));
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.");
    } finally {
      setEnvoi(null);
    }
  }

  if (!niveau) return null;
  const actuel = envoi === "auto" ? niveau.conseil : (envoi ?? niveau.niveau);
  return (
    <section aria-labelledby="titre-niveau" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
      <h2 className="text-2xl font-bold" id="titre-niveau">{t("Mon niveau de travail")}</h2>
      <div aria-busy={envoi !== null} aria-labelledby="titre-niveau" className="mt-4 grid gap-2 sm:grid-cols-3" role="group">
        {NIVEAUX.map(({ valeur, libelle, detail, icone: Icone, fond }) => {
          const choisi = actuel === valeur;
          return (
            <button
              aria-pressed={choisi}
              className={`flex min-h-11 items-center gap-3 rounded-2xl p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-900 ${
                choisi ? "bg-indigo-900 text-white" : "bg-white text-indigo-900 hover:bg-indigo-100"
              }`}
              key={valeur}
              onClick={() => void choisir(valeur)}
              type="button"
            >
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-indigo-900 ${fond}`}>
                <Icone aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-bold">{t(libelle)}</span>
                <span className="block text-sm">{t(detail)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-700">
        <p role="status">
          {niveau.choisi ? t("Vous avez choisi ce niveau.") : t(niveau.raison)}{" "}
          {t("Ce niveau servira pour vos prochaines fiches, vos quiz et vos exercices.")}
        </p>
        {niveau.choisi ? (
          <button className={petitNeutre} onClick={() => void choisir(null)} type="button">
            {t("Laisser GradeTrack choisir")}
          </button>
        ) : null}
      </div>
      {erreur ? <p className="mt-2 text-sm font-medium text-red-700" role="alert">{t(erreur)}</p> : null}
    </section>
  );
}
