"use client";

import { TriangleAlert } from "lucide-react";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";

const nombre = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
const SEUIL = 10;

export type Barre = { cle: string; nom: string; valeur: number; detail?: string };

/** Une moyenne sur 20 par ligne, sur fond bleu nuit. Le trait blanc marque 10 ; dessous, une icône le dit aussi. */
export function Barres({ lignes }: { lignes: Barre[] }) {
  const t = useT();
  return (
    <>
      <ul className="space-y-3.5">
        {lignes.map((l) => {
          const sous = l.valeur < SEUIL;
          return (
            <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5" key={l.cle}>
              <p className="min-w-0 font-medium">
                {l.nom}
                {l.detail ? <span className="block text-sm font-normal text-indigo-100">{l.detail}</span> : null}
              </p>
              <p className={`flex items-center gap-1.5 self-start font-bold tabular-nums ${sous ? "text-sable" : ""}`}>
                {sous ? <TriangleAlert aria-hidden="true" className="h-4 w-4" /> : null}
                {nombre(t).format(l.valeur)}
                <span className="sr-only">/20{sous ? t(", sous la moyenne") : ""}</span>
              </p>
              <span aria-hidden="true" className="relative col-span-2 h-2.5 rounded-full bg-indigo-700">
                <span
                  className={`block h-full rounded-full ${sous ? "bg-sable" : "bg-sauge-clair"}`}
                  style={{ width: `${Math.min(Math.max(l.valeur / 20, 0), 1) * 100}%` }}
                />
                <span className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-white" />
              </span>
            </li>
          );
        })}
      </ul>
      <p aria-hidden="true" className="mt-4 flex items-center gap-2 text-sm text-indigo-100">
        <span className="h-4 w-0.5 bg-white" />
        {t("Le trait marque {0}/20", SEUIL)}
      </p>
    </>
  );
}

/** Une moyenne en très grand. */
export function GrandeMoyenne({ valeur }: { valeur: number }) {
  const t = useT();
  return (
    <p className="font-titre text-7xl font-bold tabular-nums tracking-tighter">
      {nombre(t).format(valeur)}
      <span className="text-xl tracking-normal text-indigo-200">/20</span>
    </p>
  );
}
