import Link from "next/link";

type StudentPage =
  | "progression"
  | "notes"
  | "planification"
  | "ressources"
  | "school";

type StudentNavigationProps = {
  currentPage: StudentPage;
};

const links: { href: string; label: string; page: StudentPage }[] = [
  { href: "/dashboard", label: "Ma progression", page: "progression" },
  { href: "/dashboard/notes", label: "Mes notes", page: "notes" },
  {
    href: "/dashboard/planification",
    label: "Planification",
    page: "planification",
  },
  { href: "/dashboard/ressources", label: "Ressources", page: "ressources" },
  { href: "/ecole", label: "Mon école", page: "school" },
];

export function StudentNavigation({
  currentPage,
}: StudentNavigationProps) {
  return (
    <nav aria-label="Navigation de l’espace élève">
      <ul className="flex flex-wrap gap-2">
        {links.map(({ href, label, page }) => {
          const current = page === currentPage;
          return (
            <li key={page}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-lg border px-4 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 ${
                  current
                    ? "border-indigo-700 bg-indigo-50 font-semibold text-indigo-950 underline decoration-2 underline-offset-4"
                    : "border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
