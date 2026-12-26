"use client";

import { Users } from "lucide-react";

import { useT } from "@/lib/langue/contexte";

/** Classe qui reçoit l'envoi. `nombre` : élèves inscrits, null tant que la liste charge. */
export type ClasseCible = { nom: string; nombre: number | null };

/** Juste au-dessus du bouton d'envoi : à qui cela part. */
export function Destinataires({ classe }: { classe: ClasseCible }) {
  const t = useT();
  if (classe.nombre === 0) {
    return (
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        {t("Aucun élève n’est inscrit en {0} : personne ne recevra cet envoi.", classe.nom)}
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 font-semibold text-slate-900">
      <Users aria-hidden="true" className="h-5 w-5 shrink-0" />
      {classe.nombre === null
        ? t("Destinataires : {0}", classe.nom)
        : t("Destinataires : {0}, {1} élève{2}", classe.nom, classe.nombre, classe.nombre > 1 ? "s" : "")}
    </p>
  );
}
