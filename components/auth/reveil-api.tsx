"use client";

import { useEffect } from "react";

import { reveillerApi } from "@/lib/api/client";

/** Sur les pages de connexion : le serveur est prêt quand la personne arrive dans son espace. */
export function ReveilApi() {
  useEffect(reveillerApi, []);
  return null;
}
