import { NextResponse, type NextRequest } from "next/server";

import { PUBLIC_PATHS } from "@/lib/auth";
import { COOKIE_LANGUE, lireLangue } from "@/lib/langue/traduire";
import { updateSession } from "@/lib/supabase/middleware";

/** Se lisent avec ou sans compte, sans vérifier la session. */
const PAGES_LIBRES = ["/questions", "/confidentialite"];
const PAGES_TRADUITES = [...PUBLIC_PATHS.filter((chemin) => !chemin.startsWith("/auth/")), ...PAGES_LIBRES] as string[];

/** Les pages publiques existent en deux versions déjà prêtes : même adresse, autre langue. */
function versionAnglaise(request: NextRequest, reponse: NextResponse): NextResponse {
  const { pathname } = request.nextUrl;
  const enAnglais = lireLangue(request.cookies.get(COOKIE_LANGUE)?.value) === "en";
  // Une redirection (compte déjà connecté) passe telle quelle.
  if (!enAnglais || !PAGES_TRADUITES.includes(pathname) || !reponse.headers.has("x-middleware-next")) return reponse;
  const url = request.nextUrl.clone();
  url.pathname = pathname === "/" ? "/en" : `/en${pathname}`;
  const version = NextResponse.rewrite(url);
  reponse.cookies.getAll().forEach((cookie) => version.cookies.set(cookie));
  return version;
}

export async function middleware(request: NextRequest) {
  if (PAGES_LIBRES.includes(request.nextUrl.pathname)) return versionAnglaise(request, NextResponse.next());
  return versionAnglaise(request, await updateSession(request));
}

export const config = {
  matcher: [
    /*
     * Toutes les routes sauf les assets statiques, les images et les fichiers de
     * l'application installable, lus sans session.
     */
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js$|manifest\\.webmanifest$|hors-ligne\\.html$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
