"use client";

import { Languages } from "lucide-react";

import { useT } from "@/lib/langue/contexte";
import { COOKIE_LANGUE } from "@/lib/langue/traduire";

/** Passe d'une langue à l'autre. Le nom de l'autre langue est écrit dans cette langue. */
export function ChoixLangue({ className, court = false }: { className: string; court?: boolean }) {
  const { langue } = useT();
  const autre = langue === "en" ? "fr" : "en";

  function changer() {
    document.cookie = `${COOKIE_LANGUE}=${autre}; path=/; max-age=31536000; samesite=lax`;
    window.location.reload();
  }

  return (
    <button className={className} lang={autre} onClick={changer} type="button">
      <Languages aria-hidden="true" className="h-5 w-5 shrink-0" />
      <span className={court ? "max-sm:sr-only" : undefined}>{autre === "en" ? "English" : "Français"}</span>
    </button>
  );
}
