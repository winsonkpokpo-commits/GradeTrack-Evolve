"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Printer, X } from "lucide-react";

import { BlocsBilan, verdictBilan } from "@/components/suivi/bilan-blocs";
import { boutonAction, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { fetchBilanClasse, type Bilan } from "@/lib/api/bilan";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";

const date = parLocale((locale) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }));

type Props = { classeId: string; eleveId: string; nom: string };

/** Ouvre le bilan d'un élève, imprimable pour une rencontre avec la famille. */
export function BoutonBilan(props: Props) {
  const t = useT();
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button className={`shrink-0 ${boutonAction}`} onClick={() => setOuvert(true)} type="button">
        <ClipboardList aria-hidden="true" className="h-4 w-4" />
        {t("Bilan")}{" "}
        <span className="sr-only">{props.nom}</span>
      </button>
      {ouvert ? <DialogueBilan {...props} onFerme={() => setOuvert(false)} /> : null}
    </>
  );
}

function DialogueBilan({ classeId, eleveId, nom, onFerme }: Props & { onFerme: () => void }) {
  const t = useT();
  const id = useId();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [bilan, setBilan] = useState<Bilan | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (!dialogue.current?.open) dialogue.current?.showModal();
  }, []);

  useEffect(() => {
    let actif = true;
    fetchBilanClasse(classeId, eleveId)
      .then((lu) => actif && setBilan(lu))
      .catch((cause) => actif && setErreur(cause instanceof Error ? cause.message : "Une erreur inattendue est survenue."));
    return () => {
      actif = false;
    };
  }, [classeId, eleveId]);

  // Hors de la page : à l'impression, seul le bilan reste.
  return createPortal(
    <dialog
      aria-labelledby={id}
      className="imprimable modern-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(60rem,calc(100vw-1.5rem))] overflow-y-auto rounded-3xl overflow-x-hidden bg-white p-4 text-left text-slate-900 shadow-2xl sm:p-7"
      onClose={onFerme}
      ref={dialogue}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-titre text-3xl font-bold" id={id}>
            {nom}
          </h2>
          {bilan ? (
            <p className="mt-1 text-sm text-slate-700">
              {[bilan.classe, bilan.etablissement, date(t).format(new Date(`${bilan.jour}T00:00:00`))].filter(Boolean).join(", ")}
            </p>
          ) : null}
        </div>
        <button aria-label={t("Fermer")} className={`print:hidden ${boutonNeutre}`} onClick={() => dialogue.current?.close()} type="button">
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      {erreur ? (
        <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800" role="alert">
          {t(erreur)}
        </p>
      ) : !bilan ? (
        <p className="mt-4 text-slate-700" role="status">
          {t("Préparation du bilan…")}
        </p>
      ) : (
        <>
          <p className="mb-5 mt-4 font-titre text-2xl font-bold">{verdictBilan(t, bilan)}</p>
          <BlocsBilan bilan={bilan} />
          <div className="mt-5 flex flex-wrap items-center gap-3 print:hidden">
            <button className={boutonPrincipal} onClick={() => window.print()} type="button">
              <Printer aria-hidden="true" className="h-4 w-4" />
              {t("Imprimer pour la famille")}
            </button>
            <p className="text-sm text-slate-700">{t("La partie « À faire à l’école » n’est pas imprimée.")}</p>
          </div>
        </>
      )}
    </dialog>,
    document.body,
  );
}
