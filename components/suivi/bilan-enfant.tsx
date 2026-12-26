"use client";

import { useEffect, useState } from "react";

import { BlocsBilan, verdictBilan } from "@/components/suivi/bilan-blocs";
import { fetchBilanEnfant, type Bilan } from "@/lib/api/bilan";
import { useT } from "@/lib/langue/contexte";

/** Le bilan de l'enfant suivi. À monter avec `key={eleveId}`. */
export function BilanEnfant({ eleveId }: { eleveId: string }) {
  const t = useT();
  const [bilan, setBilan] = useState<Bilan | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let actif = true;
    fetchBilanEnfant(eleveId)
      .then((lu) => actif && setBilan(lu))
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, [eleveId]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        {t("Le bilan n’a pas pu être chargé. Actualisez la page dans un instant.")}
      </p>
    );
  }
  if (!bilan) return null;
  return (
    <section aria-labelledby="bilan-enfant" className="pb-4 pt-6">
      <h2 className="mb-5 text-3xl font-bold sm:text-4xl" id="bilan-enfant">
        {verdictBilan(t, bilan)}
      </h2>
      <BlocsBilan bilan={bilan} />
    </section>
  );
}
