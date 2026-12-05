import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

type DashboardShellProps = {
  title: string;
  roleLabel: string;
  description?: string | ReactNode;
};

/**
 * Coquille commune des pages protégées pour les rôles en construction ou dédiés.
 */
export async function DashboardShell({
  title,
  roleLabel,
  description,
}: DashboardShellProps) {
  const user = await getSessionUser();

  return (
    <WorkspaceShell
      title={title}
      subtitle="Espace dédié sécurisé"
      role={user?.role ?? "eleve"}
      roleLabel={user ? ROLE_LABELS[user.role] : roleLabel}
      userEmail={user?.email}
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card lg:col-span-2">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <h2 className="text-base font-semibold text-slate-900">
                Vue d’ensemble — {title}
              </h2>
              <p className="text-sm leading-6 text-slate-600">
                {description ??
                  "Cet espace est prêt à accueillir vos prochains modules métier."}
              </p>
            </div>
          </div>
        </section>

        <aside className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Session active
          </h3>
          <p className="mt-3 text-sm font-semibold text-slate-900">
            {user?.email ?? "—"}
          </p>
          <p className="mt-1 inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            {roleLabel}
          </p>
        </aside>
      </div>
    </WorkspaceShell>
  );
}
