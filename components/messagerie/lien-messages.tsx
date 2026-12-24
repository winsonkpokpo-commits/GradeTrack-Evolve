"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { useNonLus } from "@/components/messagerie/non-lus";
import { boutonClair, boutonNuit } from "@/components/ui/boutons";

/** Accès aux messages, posé sur une photo. Il passe devant quand il y en a de nouveaux. */
export function LienMessages({ href, texte, second = false }: { href: string; texte: string; second?: boolean }) {
  const nonLus = useNonLus();
  return (
    <Link className={second && !nonLus ? boutonNuit : boutonClair} href={href}>
      <MessageCircle aria-hidden="true" className="h-4 w-4" />
      {nonLus ? `${nonLus} nouveau${nonLus > 1 ? "x" : ""} message${nonLus > 1 ? "s" : ""}` : texte}
    </Link>
  );
}
