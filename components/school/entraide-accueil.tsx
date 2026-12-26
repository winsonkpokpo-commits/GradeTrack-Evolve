"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HandHeart } from "lucide-react";

import { boutonPrincipal } from "@/components/ui/boutons";
import { fetchResumeEntraide, type ResumeEntraide } from "@/lib/api/entraide";
import { useT } from "@/lib/langue/contexte";

/** L'entrée vers l'entraide. Rien ne s'affiche pour un élève sans classe. */
export function EntraideAccueil() {
  const t = useT();
  const [resume, setResume] = useState<ResumeEntraide | null>(null);
  useEffect(() => {
    let actif = true;
    // Bloc secondaire : en cas d'échec il reste absent, sans gêner l'accueil.
    fetchResumeEntraide().then((r) => actif && setResume(r)).catch(() => undefined);
    return () => {
      actif = false;
    };
  }, []);
  if (!resume?.ouverte) return null;
  const { nouvelles_reponses: n, attendent } = resume;
  return (
    <section aria-labelledby="titre-entraide" className="flex flex-wrap items-center gap-4 rounded-3xl bg-sauge p-5 sm:p-7">
      <HandHeart aria-hidden="true" className="h-9 w-9 shrink-0 text-sauge-fonce" />
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="text-2xl font-bold" id="titre-entraide">{t("Entraide de la classe")}</h2>
        <p className="mt-1">
          {n
            ? t("{0} nouvelle{1} réponse{1} à vos questions", n, n > 1 ? "s" : "")
            : attendent
              ? t("{0} question{1} de camarades sans réponse", attendent, attendent > 1 ? "s" : "")
              : t("Un exercice vous bloque ? Demandez à vos camarades.")}
        </p>
      </div>
      <Link className={boutonPrincipal} href="/ecole/entraide">
        {n ? t("Lire les réponses") : attendent ? t("Aider un camarade") : t("Poser une question")}
      </Link>
    </section>
  );
}
