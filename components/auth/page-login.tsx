import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { ReveilApi } from "@/components/auth/reveil-api";
import { LoginForm } from "@/components/auth/login-form";
import { traducteurDe } from "@/lib/langue/serveur";
import type { Langue } from "@/lib/langue/traduire";

export function PageLogin({ langue }: { langue: Langue }) {
  const t = traducteurDe(langue);
  return (
    <AuthSplitLayout
      heading={t("Content de vous revoir.")}
      description={t("Vos notes, vos devoirs et vos révisions vous attendent.")}
      formTitle={t("Connexion")}
      formSubtitle={t("Entrez dans votre espace GradeTrack.")}
    >
      <ReveilApi />
      <LoginForm />
    </AuthSplitLayout>
  );
}
