"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  fetchNombreInvitationsParent,
  reclamerInvitationsParent,
} from "@/lib/api/suivi";
import { useT } from "@/lib/langue/contexte";

type RoleCandidatParent = "eleve" | "parent";

export function ParentInvitationClaim({
  role,
}: {
  role: RoleCandidatParent;
}) {
  const t = useT();
  const router = useRouter();
  const [nombre, setNombre] = useState<number | null>(null);
  const [chargement, setChargement] = useState(true);
  const [reclamation, setReclamation] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void fetchNombreInvitationsParent()
      .then(setNombre)
      .catch((cause) => {
        setErreur(cause instanceof Error ? cause.message : t("Chargement impossible."));
      })
      .finally(() => setChargement(false));
  }, [t]);

  async function reclamer() {
    setReclamation(true);
    setErreur(null);
    setMessage(null);
    try {
      const resultat = await reclamerInvitationsParent();
      if (resultat.nombreInvitations === 0) {
        setNombre(0);
        setMessage(t("Aucune invitation Parent ne peut être réclamée pour ce compte."));
        return;
      }

      if (resultat.compteConverti) {
        router.replace("/suivi");
        router.refresh();
        return;
      }

      setNombre(0);
      setMessage(
        t("Demande transmise. L’accès aux résultats attend encore l’acceptation de l’élève."),
      );
      router.refresh();
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("Réclamation impossible."));
    } finally {
      setReclamation(false);
    }
  }

  if (chargement && !erreur) return null;
  if (nombre === 0 && !erreur && !message) return null;

  return (
    <section
      className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5"
      aria-labelledby="parent-invitation-title"
    >
      <div>
        <h2
          id="parent-invitation-title"
          className="text-2xl font-bold"
        >
          {t("Invitation Parent")}
        </h2>
        {nombre && nombre > 0 ? (
          <p className="mt-1 text-sm leading-6 text-slate-700">
            {nombre === 1
              ? t("Une invitation attend cette adresse e-mail.")
              : t("{0} invitations attendent cette adresse e-mail.", nombre)}
            {role === "eleve"
              ? t(" La conversion est possible uniquement si ce profil Élève est vierge.")
              : ""}
          </p>
        ) : null}
      </div>

      {role === "eleve" && nombre && nombre > 0 ? (
        <p className="text-sm leading-6 text-slate-700">
          {t("En cas de conversion, les données existantes sont conservées, mais l’espace Parent remplacera l’espace Élève comme accueil. Un compte Élève ayant des notes, un trimestre ou une liaison scolaire ne peut pas être converti : utilisez une adresse e-mail distincte.")}
        </p>
      ) : null}

      {nombre && nombre > 0 ? (
        <button
          type="button"
          onClick={() => void reclamer()}
          disabled={reclamation}
          className="min-h-11 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {reclamation
            ? t("Réclamation en cours...")
            : role === "eleve"
              ? t("Convertir ce compte en Parent")
              : t("Réclamer l’invitation")}
        </button>
      ) : null}

      {message ? <p className="text-sm text-emerald-800" role="status">{t(message)}</p> : null}
      {erreur ? <p className="text-sm text-rose-800" role="alert">{t(erreur)}</p> : null}
    </section>
  );
}
