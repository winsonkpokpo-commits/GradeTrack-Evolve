import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { ReveilApi } from "@/components/auth/reveil-api";
import { SignupForm } from "@/components/auth/signup-form";
import { traducteurDe } from "@/lib/langue/serveur";
import type { Langue } from "@/lib/langue/traduire";

export function PageInscription({ langue }: { langue: Langue }) {
  const t = traducteurDe(langue);
  return (
    <AuthSplitLayout
      heading={t("Votre espace en une minute.")}
      description={t("Les données d’un élève restent privées tant qu’il n’a pas accepté de les partager.")}
      formTitle={t("Créer un compte")}
      formSubtitle={t("Pour un élève ou pour un établissement.")}
    >
      <ReveilApi />
      <SignupForm />
    </AuthSplitLayout>
  );
}
