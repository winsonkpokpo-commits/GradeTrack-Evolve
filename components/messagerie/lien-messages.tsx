"use client";

import Link from "next/link";
import { ChevronRight, MessageCircle } from "lucide-react";

import { useNonLus } from "@/components/messagerie/non-lus";

/** Accès aux messages depuis la page d'accueil, mis en avant quand il y en a de nouveaux. */
export function LienMessages({ href, texte }: { href: string; texte: string }) {
  const nonLus = useNonLus();
  return (
    <Link
      className={`flex min-h-16 items-center gap-3 rounded-2xl border p-4 shadow-card ${
        nonLus ? "border-indigo-700 bg-indigo-50" : "border-slate-200 bg-white hover:bg-slate-50"
      }`}
      href={href}
    >
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-700 text-white">
        <MessageCircle className="h-5 w-5" />
      </span>
      <span className="flex-1 text-sm font-semibold text-slate-900">
        {nonLus ? `${nonLus} nouveau${nonLus > 1 ? "x" : ""} message${nonLus > 1 ? "s" : ""}` : texte}
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 text-slate-700" />
    </Link>
  );
}
