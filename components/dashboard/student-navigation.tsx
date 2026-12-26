"use client";

import Link from "next/link";
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  FileSpreadsheet,
  GraduationCap,
  House,
  Layers,
  Menu,
  NotebookPen,
} from "lucide-react";
import { useT } from "@/lib/langue/contexte";

export type StudentPage =
  | "progression"
  | "notes"
  | "planification"
  | "ressources"
  | "carnets"
  | "revisions"
  | "school";

type StudentNavigationProps = {
  currentPage: StudentPage;
  variant?: "pills" | "sidebar" | "barre";
  pendingInvitationsCount?: number;
  /** Travail des professeurs pas encore fait. */
  travaux?: number;
  onNavigate?: () => void;
};

const links: {
  href: string;
  label: string;
  court: string;
  page: StudentPage;
  icon: typeof BarChart3;
}[] = [
  { href: "/dashboard", label: "Ma progression", court: "Accueil", page: "progression", icon: BarChart3 },
  { href: "/dashboard/notes", label: "Mes notes", court: "Notes", page: "notes", icon: FileSpreadsheet },
  {
    href: "/dashboard/planification",
    label: "Planification", court: "Planning",
    page: "planification",
    icon: CalendarClock,
  },
  { href: "/dashboard/ressources", label: "Ressources", court: "Ressources", page: "ressources", icon: BookOpen },
  { href: "/dashboard/carnets", label: "Mes carnets", court: "Carnets", page: "carnets", icon: NotebookPen },
  { href: "/dashboard/revisions", label: "Révisions", court: "Révisions", page: "revisions", icon: Layers },
  { href: "/ecole", label: "Mon école", court: "École", page: "school", icon: GraduationCap },
];

/** Lien du menu du haut, le même pour tous les rôles. */
export const lienBarre =
  "inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 font-medium text-slate-800 transition-colors hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-700 aria-[current=page]:bg-sauge/60 aria-[current=page]:font-bold aria-[current=page]:text-sauge-fonce";

export function StudentNavigation({
  currentPage,
  variant = "pills",
  pendingInvitationsCount = 0,
  travaux = 0,
  onNavigate,
}: StudentNavigationProps) {
  const t = useT();
  if (variant === "barre") {
    return (
      <nav aria-label={t("Navigation de l’espace élève")}>
        <ul className="flex gap-0.5 xl:gap-1">
          {links.map(({ href, court, page }) => (
            <li key={page}>
              <Link href={href} aria-current={page === currentPage ? "page" : undefined} className={lienBarre}>
                {t(court)}{page === "school" && pendingInvitationsCount > 0 ? (
                  <span className="rounded-full bg-sable px-1.5 text-xs font-bold leading-5 text-indigo-900">
                    {pendingInvitationsCount}
                    <span className="sr-only">{" "}{t("invitation{0} en attente", pendingInvitationsCount > 1 ? "s" : "")}</span>
                  </span>
                ) : null}
                {page === "school" ? <PastilleTravaux nombre={travaux} /> : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  if (variant === "sidebar") {
    return (
      <nav aria-label={t("Navigation de l’espace élève")}>
        <ul className="space-y-1">
          {links.map(({ href, label, page, icon: Icon }) => {
            const current = page === currentPage;
            return (
              <li key={page}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={current ? "page" : undefined}
                  className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 ${
                    current
                      ? "bg-white font-semibold text-indigo-950"
                      : "font-medium text-indigo-100 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-transform group-hover:scale-105 ${
                      current ? "text-indigo-700" : "text-indigo-200 group-hover:text-white"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate">{t(label)}</span>
                  {page === "school" && pendingInvitationsCount > 0 ? (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sable px-1.5 text-xs font-bold text-indigo-900">
                      {pendingInvitationsCount}
                    </span>
                  ) : null}
                  {page === "school" ? <PastilleTravaux nombre={travaux} /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label={t("Navigation de l’espace élève")}>
      <ul className="flex flex-wrap gap-2">
        {links.map(({ href, label, page, icon: Icon }) => {
          const current = page === currentPage;
          return (
            <li key={page}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={current ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 ${
                  current
                    ? "border-indigo-600 bg-indigo-600 font-semibold text-white shadow-sm"
                    : "border-slate-200 bg-white font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t(label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function PastilleTravaux({ nombre }: { nombre: number }) {
  const t = useT();
  if (!nombre) return null;
  return (
    <span className="rounded-full bg-terre px-1.5 text-xs font-bold leading-5 text-indigo-900">
      {nombre}
      <span className="sr-only">{" "}{t("à faire")}</span>
    </span>
  );
}

const raccourcis: { href: string; label: string; page: StudentPage; icon: typeof BarChart3 }[] = [
  { href: "/dashboard", label: "Accueil", page: "progression", icon: House },
  { href: "/dashboard/carnets", label: "Carnets", page: "carnets", icon: NotebookPen },
  { href: "/dashboard/revisions", label: "Révisions", page: "revisions", icon: Layers },
  { href: "/dashboard/notes", label: "Notes", page: "notes", icon: FileSpreadsheet },
];

/** Barre du bas sur téléphone : les pages du quotidien, à portée de pouce. */
export function StudentTabBar({ currentPage, onMore, travaux = 0 }: { currentPage: StudentPage; onMore: () => void; travaux?: number }) {
  const t = useT();
  const ailleurs = !raccourcis.some((r) => r.page === currentPage);
  const element =
    "flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 border-t-2 px-1 pb-1 pt-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-700";
  return (
    <nav
      aria-label={t("Raccourcis de l’espace élève")}
      className="barre-onglets-eleve fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {raccourcis.map(({ href, label, page, icon: Icon }) => {
          const courant = page === currentPage;
          return (
            <li className="flex flex-1" key={page}>
              <Link
                aria-current={courant ? "page" : undefined}
                className={`${element} ${
                  courant ? "border-sauge-fonce text-sauge-fonce" : "border-transparent text-slate-700 hover:text-slate-900"
                }`}
                href={href}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="inline-flex items-center gap-1">
                  {t(label)}
                  {/* Le travail des professeurs est en haut de l’accueil. */}
                  {page === "progression" ? <PastilleTravaux nombre={travaux} /> : null}
                </span>
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button
            className={`${element} ${ailleurs ? "border-sauge-fonce text-sauge-fonce" : "border-transparent text-slate-700 hover:text-slate-900"}`}
            onClick={onMore}
            type="button"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            {t("Plus")}
          </button>
        </li>
      </ul>
    </nav>
  );
}
