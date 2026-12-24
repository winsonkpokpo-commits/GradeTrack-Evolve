import { cookies } from "next/headers";
import { cache } from "react";

import { anglais } from "@/lib/langue/anglais";
import { COOKIE_LANGUE, enFrancais, lireLangue, type Langue, type Traducteur } from "@/lib/langue/traduire";

export const traducteurDe = (langue: Langue): Traducteur => (langue === "en" ? anglais : enFrancais);

/** Langue choisie sur cet appareil, pour une page déjà calculée à chaque visite. */
export const langueServeur = cache(async (): Promise<Langue> => lireLangue((await cookies()).get(COOKIE_LANGUE)?.value));

export const traducteurServeur = async (): Promise<Traducteur> => traducteurDe(await langueServeur());
