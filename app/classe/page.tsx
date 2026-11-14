import { DashboardShell } from "@/components/dashboard-shell";
import Link from "next/link";

export default function ClassePage() {
  return (
    <DashboardShell
      title="Espace professeur"
      roleLabel="Professeur"
      description={
        <>
          Gérez les invitations scolaires et le consentement des élèves.{" "}
          <Link
            href="/ecole"
            className="font-semibold text-indigo-700 underline underline-offset-2"
          >
            Ouvrir la gestion scolaire
          </Link>
        </>
      }
    />
  );
}