import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { ReveilApi } from "@/components/auth/reveil-api";
import { SignupForm } from "@/components/auth/signup-form";

export default function InscriptionPage() {
  return (
    <AuthSplitLayout
      heading="Votre espace en une minute."
      description="Les données d’un élève restent privées tant qu’il n’a pas accepté de les partager."
      formTitle="Créer un compte"
      formSubtitle="Pour un élève ou pour un établissement."
    >
      <ReveilApi />
      <SignupForm />
    </AuthSplitLayout>
  );
}
