import Link from "next/link";
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  NotebookPen,
} from "lucide-react";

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
  variant?: "pills" | "sidebar";
  collapsed?: boolean;
  pendingInvitationsCount?: number;
  onNavigate?: () => void;
};

const links: {
  href: string;
  label: string;
  page: StudentPage;
  icon: typeof BarChart3;
}[] = [
  { href: "/dashboard", label: "Ma progression", page: "progression", icon: BarChart3 },
  { href: "/dashboard/notes", label: "Mes notes", page: "notes", icon: FileSpreadsheet },
  {
    href: "/dashboard/planification",
    label: "Planification",
    page: "planification",
    icon: CalendarClock,
  },
  { href: "/dashboard/ressources", label: "Ressources", page: "ressources", icon: BookOpen },
  { href: "/dashboard/carnets", label: "Mes carnets", page: "carnets", icon: NotebookPen },
  { href: "/dashboard/revisions", label: "Révisions", page: "revisions", icon: Layers },
  { href: "/ecole", label: "Mon école", page: "school", icon: GraduationCap },
];

export function StudentNavigation({
  currentPage,
  variant = "pills",
  collapsed = false,
  pendingInvitationsCount = 0,
  onNavigate,
}: StudentNavigationProps) {
  if (variant === "sidebar") {
    return (
      <nav aria-label="Navigation de l’espace élève">
        <ul className="space-y-1">
          {links.map(({ href, label, page, icon: Icon }) => {
            const current = page === currentPage;
            return (
              <li key={page}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={current ? "page" : undefined}
                  title={collapsed ? label : undefined}
                  className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 ${
                    collapsed ? "justify-center px-2" : ""
                  } ${
                    current
                      ? "bg-indigo-600 font-semibold text-white shadow-sm shadow-indigo-950/50"
                      : "font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-transform group-hover:scale-105 ${
                      current ? "text-cyan-200" : "text-slate-400 group-hover:text-slate-200"
                    }`}
                    aria-hidden="true"
                  />
                  {!collapsed ? (
                    <span className="flex-1 truncate">{label}</span>
                  ) : null}
                  {!collapsed && page === "school" && pendingInvitationsCount > 0 ? (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-cyan-400/20 px-1.5 text-xs font-bold text-cyan-200 ring-1 ring-cyan-400/40">
                      {pendingInvitationsCount}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label="Navigation de l’espace élève">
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
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
