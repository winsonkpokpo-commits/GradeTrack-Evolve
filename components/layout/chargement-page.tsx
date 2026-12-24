"use client";


import { useT } from "@/lib/langue/contexte";
/** Affiché dès le clic, le temps que la page arrive : même cadre, contenu en attente. */
export function ChargementPage() {
  const t = useT();
  const large = "mx-auto w-[min(77.5rem,100%-1.5rem)] sm:w-[min(77.5rem,100%-2.5rem)]";
  return (
    <div className="min-h-screen bg-white">
      <p className="sr-only" role="status">
        {t("Chargement de la page…")}
      </p>
      <div aria-hidden="true">
        <div
          className={`mt-2 h-[3.75rem] rounded-2xl bg-white shadow-[0_12px_32px_-12px_rgb(13_31_60/0.35)] ring-1 ring-indigo-900/5 sm:mt-3 ${large}`}
        />
        <div className={`grid gap-4 pt-6 motion-safe:animate-pulse lg:grid-cols-5 ${large}`}>
          <div className="h-96 rounded-3xl bg-indigo-100 lg:col-span-3" />
          <div className="h-96 rounded-3xl bg-indigo-100 max-lg:hidden lg:col-span-2" />
          <div className="h-72 rounded-3xl bg-indigo-50 lg:col-span-3" />
          <div className="h-72 rounded-3xl bg-indigo-50 max-lg:hidden lg:col-span-2" />
        </div>
      </div>
    </div>
  );
}
