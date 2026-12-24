import { type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Toutes les routes sauf les assets statiques, les images et les fichiers de
     * l'application installable, lus sans session, et la page des questions fréquentes.
     */
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js$|manifest\\.webmanifest$|hors-ligne\\.html$|questions$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
