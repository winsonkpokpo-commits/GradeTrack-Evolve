"use client";

import { lazy, type ReactNode } from "react";

import type { Langue } from "@/lib/langue/traduire";

// Le dictionnaire n'est téléchargé que par ceux qui lisent en anglais. Pas `next/dynamic` : il précharge
// le fichier sans le code de la visite, et le navigateur le refuse (lib/securite/politique.ts).
const FournisseurAnglais = lazy(() => import("./fournisseur-anglais"));

export function FournisseurLangue({ langue, children }: { langue: Langue; children: ReactNode }) {
  return langue === "en" ? <FournisseurAnglais>{children}</FournisseurAnglais> : children;
}
