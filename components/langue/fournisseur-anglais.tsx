"use client";

import { useEffect, type ReactNode } from "react";

import { anglais } from "@/lib/langue/anglais";
import { ContexteLangue } from "@/lib/langue/contexte";

export default function FournisseurAnglais({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = "en";
    return () => {
      document.documentElement.lang = "fr";
    };
  }, []);
  return (
    <ContexteLangue.Provider value={anglais}>
      <div className="contents" lang="en">
        {children}
      </div>
    </ContexteLangue.Provider>
  );
}
