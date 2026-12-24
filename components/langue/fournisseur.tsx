"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";

import type { Langue } from "@/lib/langue/traduire";

// Le dictionnaire n'est téléchargé que par ceux qui lisent en anglais.
const FournisseurAnglais = dynamic(() => import("./fournisseur-anglais"));

export function FournisseurLangue({ langue, children }: { langue: Langue; children: ReactNode }) {
  return langue === "en" ? <FournisseurAnglais>{children}</FournisseurAnglais> : children;
}
