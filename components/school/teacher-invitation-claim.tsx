"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  accepterInvitationProfesseur,
  fetchInvitationsProfesseurRecues,
  refuserInvitationProfesseur,
  type InvitationProfesseurRecue,
} from "@/lib/api/ecole";
import { getRoleHomePath } from "@/lib/auth";

/**
 * Invitations à enseigner adressées à l'e-mail vérifié du compte connecté.
 * Rien n'est affiché s'il n'y en a aucune.
 */
export function TeacherInvitationClaim() {
  const router = useRouter();
  const [invitations, setInvitations] = useState<InvitationProfesseurRecue[]>([]);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void fetchInvitationsProfesseurRecues()
      .then(setInvitations)
      .catch((cause) => {
        setErreur(cause instanceof Error ? cause.message : "Chargement impossible.");
      });
  }, []);

  async function accepter(invitation: InvitationProfesseurRecue) {
    setEnCours(invitation.id);
    setErreur(null);
    setMessage(null);
    try {
      await accepterInvitationProfesseur(invitation.id);
      router.replace(getRoleHomePath("professeur"));
      router.refresh();
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : "Acceptation impossible.");
    } finally {
      setEnCours(null);
    }
  }

  async function refuser(invitation: InvitationProfesseurRecue) {
    setEnCours(invitation.id);
    setErreur(null);
    setMessage(null);
    try {
      await refuserInvitationProfesseur(invitation.id);
      setInvitations((actuelles) => actuelles.filter((i) => i.id !== invitation.id));
      setMessage(`Invitation de ${invitation.etablissement_nom} refusée.`);
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : "Refus impossible.");
    } finally {
      setEnCours(null);
    }
  }

  if (invitations.length === 0 && !erreur && !message) return null;

  return (
    <section
      className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5"
      aria-labelledby="teacher-invitation-title"
    >
      <div>
        <h2 id="teacher-invitation-title" className="text-base font-semibold text-slate-900">
          Invitation à enseigner
        </h2>
        {invitations.length > 0 ? (
          <p className="mt-1 text-sm leading-6 text-slate-700">
            En acceptant, ce compte devient un compte Professeur et l’espace
            Professeur remplace l’espace Élève. Un compte Élève qui contient déjà
            des notes, des périodes ou une liaison scolaire ne peut pas être
            converti : utilisez une adresse e-mail distincte.
          </p>
        ) : null}
      </div>

      {invitations.length > 0 ? (
        <ul className="space-y-3">
          {invitations.map((invitation) => (
            <li
              key={invitation.id}
              className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="text-sm">
                <p className="font-medium text-slate-900">
                  {invitation.etablissement_nom} — {invitation.classe_nom}
                </p>
                {invitation.specialite ? (
                  <p className="text-slate-500">Spécialité : {invitation.specialite}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={enCours !== null}
                  onClick={() => void accepter(invitation)}
                  aria-label={`Accepter l’invitation de ${invitation.etablissement_nom}`}
                  className="min-h-11 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
                >
                  {enCours === invitation.id ? "Traitement..." : "Accepter"}
                </button>
                <button
                  type="button"
                  disabled={enCours !== null}
                  onClick={() => void refuser(invitation)}
                  aria-label={`Refuser l’invitation de ${invitation.etablissement_nom}`}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
                >
                  Refuser
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {message ? <p className="text-sm text-emerald-800" role="status">{message}</p> : null}
      {erreur ? <p className="text-sm text-rose-800" role="alert">{erreur}</p> : null}
    </section>
  );
}
