"use client";

import { createContext, useContext } from "react";

import { enFrancais, type Traducteur } from "@/lib/langue/traduire";

export const ContexteLangue = createContext<Traducteur>(enFrancais);

export const useT = (): Traducteur => useContext(ContexteLangue);
