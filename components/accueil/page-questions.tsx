import Link from "next/link";

import { Questions } from "@/components/accueil/questions";
import { ChoixLangue } from "@/components/langue/choix-langue";
import { boutonPrincipal } from "@/components/ui/boutons";
import { Logo } from "@/components/ui/logo";
import { Eureka } from "@/components/ui/personnages";
import { traducteurDe } from "@/lib/langue/serveur";
import type { Langue } from "@/lib/langue/traduire";

/** Lue avec ou sans compte : le middleware laisse passer cette page. */
export function PageQuestions({ langue }: { langue: Langue }) {
  const t = traducteurDe(langue);
  return (
    <div className="mx-auto w-[min(56rem,100%-1.5rem)] py-4 text-indigo-900 sm:py-6">
      <header className="flex items-center justify-between gap-4">
        <Link className="rounded-xl" href="/">
          <Logo />
        </Link>
        <ChoixLangue className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 font-medium transition-colors hover:bg-indigo-50 ml-auto" court />
        <Link className={boutonPrincipal} href="/login">
          {t("Mon espace")}
        </Link>
      </header>
      <main className="mt-6 rounded-[1.75rem] bg-sable p-3 sm:p-8">
        <div className="flex items-end justify-between gap-4 px-2 pb-5 pt-3">
          <h1 className="text-4xl font-bold leading-[1.08] sm:text-5xl">{t("Questions fréquentes")}</h1>
          <Eureka className="w-24 sm:w-32" />
        </div>
        <Questions />
      </main>
    </div>
  );
}
