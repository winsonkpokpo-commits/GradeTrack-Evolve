import { PageLogin } from "@/components/auth/page-login";
import { FournisseurLangue } from "@/components/langue/fournisseur";

/** Servie à la place de la page française quand l'appareil est en anglais (middleware). */
export default function Page() {
  return (
    <FournisseurLangue langue="en">
      <PageLogin langue="en" />
    </FournisseurLangue>
  );
}
