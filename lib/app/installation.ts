"use client";

import { useSyncExternalStore } from "react";

import { SIGNAL } from "@/lib/app/script-installation";

/** Événement de Chrome et Edge : le navigateur accepte de proposer l'installation, une seule fois. */
type Invitation = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window {
    invitationInstallation?: Invitation;
  }
}

/** `bouton` : un appui suffit. `iphone` : Safari ne laisse que son menu Partager. */
export type Installation = "bouton" | "iphone" | null;

function lire(): Installation {
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone || window.matchMedia?.("(display-mode: standalone)").matches) return null;
  if (window.invitationInstallation) return "bouton";
  // Un iPad se présente comme un Mac, mais avec un écran tactile.
  const apple = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  return apple ? "iphone" : null;
}

function suivre(prevenir: () => void) {
  window.addEventListener(SIGNAL, prevenir);
  return () => window.removeEventListener(SIGNAL, prevenir);
}

export const useInstallation = (): Installation => useSyncExternalStore(suivre, lire, () => null);

/** À appeler pendant l'appui : le navigateur l'exige. */
export async function installer(): Promise<void> {
  const invitation = window.invitationInstallation;
  if (!invitation) return;
  try {
    await invitation.prompt();
    await invitation.userChoice;
  } finally {
    // Elle ne sert qu'une fois ; Chrome en renverra une s'il le veut.
    if (window.invitationInstallation === invitation) window.invitationInstallation = undefined;
    window.dispatchEvent(new Event(SIGNAL));
  }
}
