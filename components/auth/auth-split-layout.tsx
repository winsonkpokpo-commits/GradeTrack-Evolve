import type { ReactNode } from "react";
import Link from "next/link";

import { ChoixLangue } from "@/components/langue/choix-langue";
import { Logo } from "@/components/ui/logo";
import { Photo } from "@/components/ui/photo";

type AuthSplitLayoutProps = {
  heading: string;
  description: string;
  formTitle: string;
  formSubtitle: string;
  children: ReactNode;
};

/** Photo et phrase d'accueil d'un côté, formulaire de l'autre. Sur téléphone, le formulaire vient vite. */
export function AuthSplitLayout({ heading, description, formTitle, formSubtitle, children }: AuthSplitLayoutProps) {
  return (
    <main className="grid min-h-screen gap-2 p-2 text-indigo-900 lg:grid-cols-[1.1fr_1fr] lg:p-3">
      <section className="relative isolate flex min-h-72 flex-col justify-between gap-16 overflow-hidden rounded-3xl p-5 text-white sm:p-10 lg:p-12">
        <Photo cadrage="object-[62%_22%] lg:object-[70%_center]" nom="duo" prioritaire taille="(min-width: 1024px) 55vw, 100vw" />
        <div className="flex items-start justify-between gap-4">
          <Link className="rounded-xl" href="/">
            <Logo clair />
          </Link>
          <ChoixLangue className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-950/70 px-3.5 font-medium text-white transition-colors hover:bg-indigo-950" />
        </div>
        <div>
          <h1 className="max-w-[13ch] text-4xl font-bold leading-[1.06] sm:text-5xl xl:text-6xl">{heading}</h1>
          <p className="mt-4 hidden max-w-[42ch] text-pretty text-lg sm:block">{description}</p>
        </div>
      </section>

      <section className="flex items-center justify-center px-3 py-8 sm:px-8">
        <div className="w-full max-w-md">
          <h2 className="text-3xl font-bold sm:text-4xl">{formTitle}</h2>
          <p className="mb-7 mt-2 text-slate-700">{formSubtitle}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
