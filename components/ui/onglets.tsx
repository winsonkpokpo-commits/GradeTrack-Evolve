"use client";

import { useRef, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";

export type Onglet<T extends string> = { id: T; label: string; icone: LucideIcon; nombre?: number };

/**
 * Onglets sur une ligne, qui défile si l'écran est étroit. Les flèches déplacent le focus, Entrée ou Espace
 * ouvre : les panneaux chargent des données, on ne les ouvre pas au passage.
 * Panneau associé : `role="tabpanel"` et `aria-labelledby={`${prefixe}-${id}`}`.
 */
export function Onglets<T extends string>({
  label,
  prefixe,
  onglets,
  actif,
  onChange,
}: {
  label: string;
  prefixe: string;
  onglets: Onglet<T>[];
  actif: T;
  onChange: (id: T) => void;
}) {
  const boutons = useRef<(HTMLButtonElement | null)[]>([]);

  function touche(event: KeyboardEvent) {
    const ici = boutons.current.findIndex((b) => b === document.activeElement);
    const cible = {
      ArrowRight: (ici + 1) % onglets.length,
      ArrowLeft: (ici - 1 + onglets.length) % onglets.length,
      Home: 0,
      End: onglets.length - 1,
    }[event.key];
    if (cible === undefined) return;
    event.preventDefault();
    boutons.current[cible]?.focus();
  }

  return (
    <div
      aria-label={label}
      className="flex max-w-full gap-1 overflow-x-auto rounded-2xl [scrollbar-width:thin] bg-indigo-50 p-1.5 sm:w-fit"
      onKeyDown={touche}
      role="tablist"
    >
      {onglets.map(({ id, label: nom, icone: Icone, nombre }, n) => (
        <button
          aria-selected={actif === id}
          // Onglet choisi : fond sombre et trait (jamais la couleur seule).
          className="relative flex min-h-12 flex-none items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-indigo-900 transition-colors hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 aria-selected:bg-indigo-900 aria-selected:text-white aria-selected:after:absolute aria-selected:after:inset-x-3 aria-selected:after:bottom-1.5 aria-selected:after:border-b-2 aria-selected:after:border-sauge-clair aria-selected:focus-visible:outline-white"
          id={`${prefixe}-${id}`}
          key={id}
          onClick={() => onChange(id)}
          ref={(b) => {
            boutons.current[n] = b;
          }}
          role="tab"
          tabIndex={actif === id ? 0 : -1}
          type="button"
        >
          <Icone aria-hidden="true" className="h-4 w-4 shrink-0" />
          {nom}
          {nombre ? (
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-sable px-1.5 text-sm font-bold text-indigo-900">
              {nombre}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
