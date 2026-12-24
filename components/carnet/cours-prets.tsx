"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonPrincipal } from "@/components/ui/boutons";
import type { DocumentFamille } from "@/lib/api/cahier";
import { recupererCours } from "@/lib/api/cours";
import { contenuCours } from "@/lib/classe/cahier";
import { useT } from "@/lib/langue/contexte";

/** Cours préparés par les professeurs : un appui, et tout est dans le carnet. */
export function CoursPrets({ documents }: { documents: DocumentFamille[] }) {
  const t = useT();
  const router = useRouter();
  const [envoi, setEnvoi] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const cours = documents.filter((d) => d.cours && !d.cours.carnet_id);
  if (!cours.length) return null;

  async function ajouter(id: string) {
    setEnvoi(id);
    setErreur(null);
    try {
      const { carnet_id } = await recupererCours(id);
      router.push(`/dashboard/carnets/${carnet_id}`);
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue."));
      setEnvoi(null);
    }
  }

  return (
    <section aria-labelledby="titre-cours-prets" className="rounded-3xl bg-sauge p-5 sm:p-7">
      <h2 className="text-2xl font-bold" id="titre-cours-prets">
        {t("Préparés par vos professeurs")}
      </h2>
      {erreur ? (
        <p className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {cours.map((d) => (
          <li className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3" key={d.id}>
            <PastilleMatiere nom={d.matiere} />
            <div className="min-w-0 flex-1 basis-40">
              <h3 className="break-words font-bold">{d.titre}</h3>
              <p className="text-sm">
                {t("{0} : {1}", t(d.matiere), contenuCours(d, t))}</p>
            </div>
            <button
              aria-label={t("Ajouter à mes carnets : {0}", d.titre)}
              className={boutonPrincipal}
              disabled={envoi !== null}
              onClick={() => void ajouter(d.id)}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              {envoi === d.id ? t("Ajout…") : t("Ajouter")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
