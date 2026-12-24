import { PageInscription } from "@/components/auth/page-inscription";
import { FournisseurLangue } from "@/components/langue/fournisseur";

/** Servie à la place de la page française quand l'appareil est en anglais (middleware). */
export default function Page() {
  return (
    <FournisseurLangue langue="en">
      <PageInscription langue="en" />
    </FournisseurLangue>
  );
}
