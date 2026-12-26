import { Dumbbell, Mountain, Sprout, type LucideIcon } from "lucide-react";

import type { NiveauExercice } from "@/lib/api/exercices-classe";

/** Même icône et même couleur chez le professeur et chez l'élève. */
export const APPARENCE_NIVEAU: Record<NiveauExercice, { icone: LucideIcon; fond: string; resume: string }> = {
  bases: { icone: Sprout, fond: "bg-sauge", resume: "Une étape à la fois, avec des indices." },
  consolider: { icone: Dumbbell, fond: "bg-sable", resume: "L’exercice habituel de la classe." },
  approfondir: { icone: Mountain, fond: "bg-indigo-100", resume: "Moins d’aide, et vous choisissez la méthode." },
};
