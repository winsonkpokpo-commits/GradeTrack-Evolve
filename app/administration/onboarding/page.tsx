import { redirect } from "next/navigation";

import { AdminOnboardingPanel } from "@/components/auth/admin-onboarding-panel";
import { LogoutButton } from "@/components/logout-button";
import { getRoleHomePath } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function AdminOnboardingPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <header className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Configuration du compte établissement
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Confirmez votre adresse e-mail pour créer un établissement ou
            demandez l’approbation d’une administration existante.
          </p>
        </div>
        <LogoutButton />
      </header>
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <AdminOnboardingPanel />
      </section>
    </main>
  );
}
