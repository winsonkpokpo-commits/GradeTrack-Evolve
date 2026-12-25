import { redirect } from "next/navigation";

import { CarnetWorkspace } from "@/components/carnet/carnet-workspace";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function CarnetPage({
  params,
  searchParams,
}: {
  params: Promise<{ carnetId: string }>;
  searchParams: Promise<{ source?: string | string[]; passage?: string | string[] }>;
}) {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));
  const [{ carnetId }, { source, passage }] = await Promise.all([params, searchParams]);

  return (
    <WorkspaceShell
      title={t("Carnet")}
      sansEntete
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="carnets"
    >
      <CarnetWorkspace
        carnetId={carnetId}
        passageDepart={typeof passage === "string" ? passage : undefined}
        sourceDepart={typeof source === "string" ? source : undefined}
      />
    </WorkspaceShell>
  );
}
