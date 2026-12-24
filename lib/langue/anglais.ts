import { EN } from "@/lib/langue/en";
import { MOTIFS_EN } from "@/lib/langue/en-motifs";
import { creerTraducteur } from "@/lib/langue/traduire";

export const anglais = creerTraducteur("en", EN, MOTIFS_EN);
