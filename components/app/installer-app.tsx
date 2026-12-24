"use client";

import { useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";

import { installer, useInstallation } from "@/lib/app/installation";
import { useT } from "@/lib/langue/contexte";

/** Mettre GradeTrack sur l'écran d'accueil. Absent si c'est déjà fait ou si l'appareil ne le permet pas. */
export function InstallerApp() {
  const t = useT();
  const moyen = useInstallation();
  const [etapes, setEtapes] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  if (!moyen) return null;

  async function appuyer() {
    if (moyen === "iphone") {
      setEtapes((ouvertes) => !ouvertes);
      return;
    }
    if (envoi) return;
    setEnvoi(true);
    await installer().catch(() => undefined);
    setEnvoi(false);
  }

  return (
    <div className="rounded-2xl bg-sable text-indigo-900">
      <button
        aria-disabled={envoi || undefined}
        aria-expanded={moyen === "iphone" ? etapes : undefined}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        onClick={() => void appuyer()}
        type="button"
      >
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-900 text-white">
          <Download className="h-5 w-5" />
        </span>
        <span>
          <span className="block font-bold">{t("Installer l’application")}</span>
          <span className="block text-sm">{t("Gratuit, sur l’écran d’accueil")}</span>
        </span>
      </button>
      {etapes ? (
        <ol className="space-y-2 px-3 pb-4 pt-1 text-sm">
          <li className="flex items-center gap-3">
            <Share aria-hidden="true" className="mx-2.5 h-5 w-5 shrink-0" />
            <span>{t("Dans votre navigateur, appuyez sur")}{" "}<strong>{t("Partager")}</strong>.</span>
          </li>
          <li className="flex items-center gap-3">
            <SquarePlus aria-hidden="true" className="mx-2.5 h-5 w-5 shrink-0" />
            <span>{t("Choisissez")}{" "}<strong>{t("Sur l’écran d’accueil")}</strong>{t(", puis")}{" "}<strong>{t("Ajouter")}</strong>.</span>
          </li>
        </ol>
      ) : null}
    </div>
  );
}
