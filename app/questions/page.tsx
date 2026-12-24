import type { Metadata } from "next";
import Link from "next/link";

import { Questions } from "@/components/accueil/questions";
import { boutonPrincipal } from "@/components/ui/boutons";
import { Logo } from "@/components/ui/logo";
import { Eureka } from "@/components/ui/personnages";

export const metadata: Metadata = {
  title: "Questions fréquentes, GradeTrack",
  description: "Notes, Eureka, classe, parents et professeurs : les réponses courtes.",
};

/** Lue avec ou sans compte : le middleware laisse passer cette page. */
export default function PageQuestions() {
  return (
    <div className="mx-auto w-[min(56rem,100%-1.5rem)] py-4 text-indigo-900 sm:py-6">
      <header className="flex items-center justify-between gap-4">
        <Link className="rounded-xl" href="/">
          <Logo />
        </Link>
        <Link className={boutonPrincipal} href="/login">
          Mon espace
        </Link>
      </header>
      <main className="mt-6 rounded-[1.75rem] bg-sable p-3 sm:p-8">
        <div className="flex items-end justify-between gap-4 px-2 pb-5 pt-3">
          <h1 className="text-4xl font-bold leading-[1.08] sm:text-5xl">Questions fréquentes</h1>
          <Eureka className="w-24 sm:w-32" />
        </div>
        <Questions />
      </main>
    </div>
  );
}
