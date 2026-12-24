"use client";

import { useRef, useState, type FormEvent } from "react";

import { CONFIRMATION_SUPPRESSION, supprimerMonCompte } from "@/lib/api/compte";
import { oublierTousLesPdf } from "@/lib/documents/appareil";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/langue/contexte";

/** Après suppression, le compte n'existe plus : on efface seulement la session locale. */
async function quitterApresSuppression(): Promise<void> {
  await oublierTousLesPdf();
  await createClient().auth.signOut({ scope: "local" });
  window.location.assign("/login?compte=supprime");
}

const CE_QUI_EST_SUPPRIME = {
  eleve: [
    "vos notes, y compris celles saisies par vos professeurs ;",
    "vos carnets, sources, fiches, quiz et objectifs ;",
    "vos plans d’étude, disponibilités et recommandations ;",
    "vos liens avec votre école et avec vos parents.",
  ],
  parent: ["vos liens de suivi avec vos enfants ;", "les invitations de suivi qui vous étaient adressées."],
} as const;

export function SuppressionCompte({
  role,
  apresSuppression = quitterApresSuppression,
}: {
  role: "eleve" | "parent";
  apresSuppression?: () => Promise<void> | void;
}) {
  const t = useT();
  const dialogue = useRef<HTMLDialogElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const [saisie, setSaisie] = useState("");
  const [invalide, setInvalide] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  function ouvrir() {
    setSaisie("");
    setInvalide(false);
    setErreur(null);
    dialogue.current?.showModal();
  }

  async function confirmer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saisie.trim() !== CONFIRMATION_SUPPRESSION) {
      setInvalide(true);
      champ.current?.focus();
      return;
    }
    setEnvoi(true);
    setErreur(null);
    try {
      await supprimerMonCompte(CONFIRMATION_SUPPRESSION);
      await apresSuppression();
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("La suppression a échoué. Réessayez."));
      setEnvoi(false);
    }
  }

  return (
    <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-card">
      <h2 className="text-base font-semibold text-red-800">{t("Supprimer mon compte")}</h2>
      <p className="mt-2 text-sm text-slate-700">
        {t("La suppression est immédiate et définitive. Elle efface votre compte et :")}
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
        {CE_QUI_EST_SUPPRIME[role].map((ligne) => (
          <li key={ligne}>{t(ligne)}</li>
        ))}
      </ul>
      <button
        className="mt-4 min-h-10 rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
        onClick={ouvrir}
        type="button"
      >
        {t("Supprimer mon compte…")}
      </button>

      <dialog
        aria-labelledby="titre-suppression-compte"
        className="modern-dialog m-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        ref={dialogue}
      >
        <h1 className="text-lg font-bold" id="titre-suppression-compte">
          {t("Supprimer définitivement votre compte ?")}
        </h1>
        <p className="mt-2 text-sm text-slate-700">{t("Cette action ne peut pas être annulée.")}</p>
        <form className="mt-4 space-y-3" noValidate onSubmit={(event) => void confirmer(event)}>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-700" htmlFor="confirmation-suppression">
              {t("Pour confirmer, tapez {0}", CONFIRMATION_SUPPRESSION)}
            </label>
            <input
              aria-describedby={invalide ? "erreur-confirmation-suppression" : undefined}
              aria-invalid={invalide}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base"
              id="confirmation-suppression"
              name="confirmation"
              onChange={(event) => {
                setSaisie(event.target.value);
                if (invalide) setInvalide(false);
              }}
              ref={champ}
              spellCheck={false}
              type="text"
              value={saisie}
            />
            {invalide ? (
              <p className="text-sm text-red-700" id="erreur-confirmation-suppression">
                {t("Erreur : tapez exactement {0}, en majuscules.", CONFIRMATION_SUPPRESSION)}
              </p>
            ) : null}
          </div>
          {erreur ? (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
              {t(erreur)}</p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              autoFocus
              className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
              onClick={() => dialogue.current?.close()}
              type="button"
            >
              {t("Annuler")}
            </button>
            <button
              className="min-h-11 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
              disabled={envoi}
              type="submit"
            >
              {envoi ? t("Suppression…") : t("Supprimer définitivement")}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
