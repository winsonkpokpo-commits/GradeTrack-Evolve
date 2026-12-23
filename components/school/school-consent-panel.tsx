"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  GraduationCap,
  Link2,
  MailPlus,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import {
  accepterInvitationScolaire,
  annulerInvitationScolaire,
  creerInvitationScolaire,
  fetchClassesScolairesGerees,
  fetchEtablissementsAdmin,
  fetchInvitationsScolaires,
  fetchLiaisonsScolaires,
  quitterLiaisonScolaire,
  revoquerLiaisonScolaire,
  type ClasseScolaireGeree,
  type InvitationScolaire,
  type LiaisonScolaire,
} from "@/lib/api/ecole";
import { fonctionDe } from "@/lib/ecole/direction";

type SchoolConsentPanelProps = {
  mode: "eleve" | "personnel";
};

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : "Une erreur inattendue est survenue. Réessayez.";
}

function versDateLocaleInput(date: Date): string {
  const decalage = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - decalage).toISOString().slice(0, 16);
}

function dateExpirationParDefaut(): string {
  return versDateLocaleInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
}

function afficherDateUtc(valeur: string): string {
  return `${new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(valeur))} UTC`;
}

const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

function estDepartEleve(liaison: LiaisonScolaire): boolean {
  return liaison.can_quit && !liaison.can_revoke;
}

export function SchoolConsentPanel({ mode }: SchoolConsentPanelProps) {
  const [invitations, setInvitations] = useState<InvitationScolaire[]>([]);
  const [classes, setClasses] = useState<ClasseScolaireGeree[]>([]);
  const [liaisons, setLiaisons] = useState<LiaisonScolaire[]>([]);
  // Surveillant général : consultation seule.
  const [consultation, setConsultation] = useState(false);
  const [email, setEmail] = useState("");
  const [expiration, setExpiration] = useState(dateExpirationParDefaut);
  const [chargement, setChargement] = useState(true);
  const [enregistrement, setEnregistrement] = useState(false);
  const [invitationActive, setInvitationActive] = useState<string | null>(null);
  const [liaisonActive, setLiaisonActive] = useState<string | null>(null);
  const [invitationAAnnuler, setInvitationAAnnuler] =
    useState<InvitationScolaire | null>(null);
  const [liaisonARevoquer, setLiaisonARevoquer] =
    useState<LiaisonScolaire | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState("");
  const dialogueRef = useRef<HTMLDialogElement>(null);
  const dialogueRevocationRef = useRef<HTMLDialogElement>(null);

  const chargerDonnees = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      const [invitationsChargees, classesChargees, liaisonsChargees, etablissements] =
        await Promise.all([
          fetchInvitationsScolaires(),
          mode === "personnel"
            ? fetchClassesScolairesGerees()
            : Promise.resolve([]),
          fetchLiaisonsScolaires(),
          mode === "personnel" ? fetchEtablissementsAdmin() : Promise.resolve([]),
        ]);
      setConsultation(
        etablissements.length > 0 &&
          etablissements.every((e) => fonctionDe(e) === "surveillant"),
      );
      setInvitations(invitationsChargees);
      setClasses(classesChargees);
      setLiaisons(liaisonsChargees);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, [mode]);

  useEffect(() => {
    void chargerDonnees();
  }, [chargerDonnees]);

  async function soumettreInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    setStatut("");
    const donnees = new FormData(event.currentTarget);
    const classeId = donnees.get("classe_id");
    const emailInvite = donnees.get("email_invite");
    const expirationLocale = donnees.get("expire_le");

    if (
      typeof classeId !== "string" ||
      typeof emailInvite !== "string" ||
      typeof expirationLocale !== "string"
    ) {
      setErreur("Sélectionnez une classe et complétez les champs requis.");
      return;
    }

    const expirationIso = new Date(expirationLocale);
    if (Number.isNaN(expirationIso.getTime())) {
      setErreur("Choisissez une date d’expiration valide.");
      return;
    }

    setEnregistrement(true);
    try {
      await creerInvitationScolaire({
        classe_id: classeId,
        email_invite: emailInvite.trim(),
        expire_le: expirationIso.toISOString(),
      });
      setEmail("");
      setExpiration(dateExpirationParDefaut());
      setStatut(
        "Invitation envoyée. La liaison ne sera active qu’après acceptation par l’élève.",
      );
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnregistrement(false);
    }
  }

  async function accepterInvitation(invitation: InvitationScolaire) {
    setInvitationActive(invitation.id);
    setErreur(null);
    setStatut("");
    try {
      await accepterInvitationScolaire(invitation.id);
      setStatut(
        "Invitation acceptée. Votre liaison scolaire est maintenant active.",
      );
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setInvitationActive(null);
    }
  }

  function ouvrirConfirmation(invitation: InvitationScolaire) {
    setInvitationAAnnuler(invitation);
    if (dialogueRef.current && !dialogueRef.current.open) {
      dialogueRef.current.showModal();
    }
  }

  async function annulerInvitation() {
    if (!invitationAAnnuler) return;
    const invitation = invitationAAnnuler;
    dialogueRef.current?.close();
    setInvitationActive(invitation.id);
    setErreur(null);
    setStatut("");
    try {
      await annulerInvitationScolaire(invitation.id);
      setStatut("Invitation annulée.");
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setInvitationActive(null);
    }
  }

  function ouvrirConfirmationRevocation(liaison: LiaisonScolaire) {
    setLiaisonARevoquer(liaison);
    if (dialogueRevocationRef.current && !dialogueRevocationRef.current.open) {
      dialogueRevocationRef.current.showModal();
    }
  }

  async function revoquerLiaison() {
    if (!liaisonARevoquer) return;
    const liaison = liaisonARevoquer;
    dialogueRevocationRef.current?.close();
    setLiaisonActive(liaison.id);
    setErreur(null);
    setStatut("");
    try {
      if (estDepartEleve(liaison)) {
        await quitterLiaisonScolaire(liaison.id);
        setStatut(
          "Tu as quitté cet établissement. Il n’a plus accès à tes résultats ; tu gardes tout ton historique.",
        );
      } else {
        await revoquerLiaisonScolaire(liaison.id);
        setStatut(
          "Liaison scolaire révoquée. Les accès futurs du personnel sont suspendus.",
        );
      }
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setLiaisonActive(null);
      setLiaisonARevoquer(null);
    }
  }

  return (
    <div className="space-y-6">
      {mode === "eleve" ? (
        <section
          aria-labelledby="school-consent-title"
          className="flex items-start gap-4 rounded-2xl border border-indigo-200/80 bg-slate-950 p-6 text-white shadow-card"
        >
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-cyan-300 ring-1 ring-indigo-400/30">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="school-consent-title"
              className="text-base font-bold text-white"
            >
              Votre consentement reste nécessaire
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-slate-300">
              Une invitation reçue par e-mail ne donne aucun accès à vos données. La liaison ne
              devient active qu’après votre acceptation avec le compte dont
              l’adresse e-mail vérifiée correspond à l’invitation.
            </p>
          </div>
        </section>
      ) : consultation ? (
        <p className="rounded-2xl border border-slate-300 bg-slate-50 p-4 text-sm font-medium text-slate-800">
          Votre fonction de surveillant général permet de consulter les invitations et les
          liaisons, sans les modifier.
        </p>
      ) : (
        <section
          aria-labelledby="create-school-invitation-title"
          className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
              <MailPlus className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="create-school-invitation-title"
                className="text-base font-semibold text-slate-900"
              >
                Inviter un élève
              </h2>
              <p className="text-xs text-slate-500">
                Choisissez une classe que vous êtes autorisé à gérer. L’accès
                scolaire ne sera activé qu’après le consentement de l’élève.
              </p>
            </div>
          </div>

          <form
            aria-labelledby="create-school-invitation-title"
            className="mt-5 grid gap-4 sm:grid-cols-2"
            onSubmit={soumettreInvitation}
          >
            <div className="sm:col-span-2">
              <label
                htmlFor="school-invitation-class"
                className="mb-1.5 block text-sm font-medium text-slate-800"
              >
                Classe
              </label>
              <select
                id="school-invitation-class"
                name="classe_id"
                required
                defaultValue=""
                className={inputClass}
              >
                <option value="" disabled>
                  Sélectionnez une classe
                </option>
                {classes.filter((classe) => !classe.annee_close).map((classe) => (
                  <option key={classe.id} value={classe.id}>
                    {classe.etablissement_nom} — {classe.nom} ({classe.niveau}
                    {classe.annee_scolaire ? `, ${classe.annee_scolaire}` : ""})
                  </option>
                ))}
              </select>
              {classes.length === 0 && !chargement && !erreur ? (
                <p className="mt-2 text-xs text-slate-500">
                  Aucune classe ne vous est actuellement attribuée pour la
                  gestion.
                </p>
              ) : null}
            </div>
            <div>
              <label
                htmlFor="school-invitation-email"
                className="mb-1.5 block text-sm font-medium text-slate-800"
              >
                Adresse e-mail de l’élève
              </label>
              <input
                id="school-invitation-email"
                name="email_invite"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={320}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="school-invitation-expiration"
                className="mb-1.5 block text-sm font-medium text-slate-800"
              >
                Expiration de l’invitation (heure locale)
              </label>
              <input
                id="school-invitation-expiration"
                name="expire_le"
                type="datetime-local"
                min={versDateLocaleInput(new Date(Date.now() + 60_000))}
                required
                value={expiration}
                onChange={(event) => setExpiration(event.target.value)}
                className={inputClass}
              />
              <p className="mt-1 text-xs text-slate-500">
                Par défaut, l’invitation expire dans 30 jours ; la date sera
                enregistrée en UTC.
              </p>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={enregistrement}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-wait disabled:opacity-60"
              >
                {enregistrement ? "Envoi en cours…" : "Envoyer l’invitation"}
              </button>
            </div>
          </form>
        </section>
      )}

      {erreur ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          {erreur}
        </p>
      ) : null}
      {statut ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-950"
        >
          {statut}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Invitations */}
        <section
          aria-labelledby="school-invitations-title"
          className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6"
        >
          <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-200/70">
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="school-invitations-title"
                className="text-base font-semibold text-slate-900"
              >
                {mode === "eleve"
                  ? "Invitations reçues"
                  : "Invitations en attente"}
              </h2>
              <p className="text-xs text-slate-500">
                {mode === "eleve"
                  ? "Vérifiez l’établissement et la classe avant d’accepter."
                  : "Les invitations expirées ou déjà traitées ne sont pas affichées."}
              </p>
            </div>
          </div>

          {chargement ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Chargement des invitations…
            </p>
          ) : invitations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-center text-sm text-slate-500">
              Aucune invitation en attente.
            </p>
          ) : (
            <ul className="space-y-3">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      {invitation.etablissement_nom} — {invitation.classe_nom}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      Adresse invitée : {invitation.email_invite}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Expire le {afficherDateUtc(invitation.expire_le)}
                    </p>
                  </div>
                  {mode === "eleve" ? (
                    <button
                      type="button"
                      disabled={invitationActive === invitation.id}
                      onClick={() => void accepterInvitation(invitation)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {invitationActive === invitation.id
                        ? "Acceptation…"
                        : "Accepter l’invitation"}
                    </button>
                  ) : consultation ? null : (
                    <button
                      type="button"
                      disabled={invitationActive === invitation.id}
                      onClick={() => ouvrirConfirmation(invitation)}
                      aria-label={`Annuler l’invitation pour ${invitation.email_invite}, classe ${invitation.classe_nom}`}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Annuler l’invitation
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Liaisons actives */}
        <section
          aria-labelledby="school-liaisons-title"
          className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6"
        >
          <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200/70">
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="school-liaisons-title"
                className="text-base font-semibold text-slate-900"
              >
                {mode === "eleve"
                  ? "Mes liaisons scolaires actives"
                  : "Liaisons scolaires actives"}
              </h2>
              <p className="text-xs text-slate-500">
                {mode === "eleve"
                  ? "Établissements avec lesquels votre dossier scolaire est actuellement synchronisé."
                  : "Élèves actuellement rattachés à vos classes ou établissements."}
              </p>
            </div>
          </div>

          {chargement ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Chargement des liaisons…
            </p>
          ) : liaisons.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-center text-sm text-slate-500">
              Aucune liaison scolaire active.
            </p>
          ) : (
            <ul className="space-y-3">
              {liaisons.map((liaison) => (
                <li
                  key={liaison.id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">
                        {liaison.etablissement_nom}
                        {liaison.classe_nom ? ` — ${liaison.classe_nom}` : ""}
                      </h3>
                      {liaison.eleve_nom || liaison.eleve_prenom ? (
                        <p className="mt-1 text-xs text-slate-600">
                          Élève :{" "}
                          {[liaison.eleve_prenom, liaison.eleve_nom]
                            .filter(Boolean)
                            .join(" ")}
                        </p>
                      ) : null}
                      {liaison.date_debut ? (
                        <p className="mt-0.5 text-xs text-slate-500">
                          Active depuis le {liaison.date_debut}
                        </p>
                      ) : null}
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      Actif
                    </span>
                  </div>
                  {!consultation && (liaison.can_revoke || liaison.can_quit) ? (
                    <button
                      type="button"
                      disabled={liaisonActive === liaison.id}
                      onClick={() => ouvrirConfirmationRevocation(liaison)}
                      aria-label={
                        estDepartEleve(liaison)
                          ? `Quitter ${liaison.etablissement_nom}`
                          : `Révoquer la liaison avec ${liaison.etablissement_nom}${liaison.eleve_nom ? ` pour ${liaison.eleve_nom}` : ""}`
                      }
                      className="inline-flex min-h-10 items-center justify-center self-start rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      {liaisonActive === liaison.id
                        ? "Révocation…"
                        : estDepartEleve(liaison)
                          ? "Quitter cet établissement"
                          : "Révoquer la liaison"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {mode === "personnel" ? (
        <dialog
          ref={dialogueRef}
          className="school-cancel-dialog m-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
          aria-labelledby="cancel-school-invitation-title"
          onClose={() => setInvitationAAnnuler(null)}
        >
          <h2
            id="cancel-school-invitation-title"
            className="text-lg font-bold"
          >
            Annuler cette invitation ?
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {invitationAAnnuler
              ? `L’invitation pour ${invitationAAnnuler.email_invite} dans la classe ${invitationAAnnuler.classe_nom} ne pourra plus être acceptée.`
              : ""}
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => dialogueRef.current?.close()}
              className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
            >
              Garder l’invitation
            </button>
            <button
              type="button"
              disabled={invitationActive !== null}
              onClick={() => void annulerInvitation()}
              className="min-h-10 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
            >
              Confirmer l’annulation
            </button>
          </div>
        </dialog>
      ) : null}

      <dialog
        ref={dialogueRevocationRef}
        className="school-cancel-dialog m-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        aria-labelledby="revoke-school-liaison-title"
        onClose={() => setLiaisonARevoquer(null)}
      >
        <h2
          id="revoke-school-liaison-title"
          className="text-lg font-bold text-red-700"
        >
          {liaisonARevoquer && estDepartEleve(liaisonARevoquer)
            ? "Quitter cet établissement ?"
            : "Révoquer cette liaison scolaire ?"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {liaisonARevoquer && estDepartEleve(liaisonARevoquer)
            ? `${liaisonARevoquer.etablissement_nom} n’aura plus accès à tes résultats. Tu gardes toutes tes notes, et tu pourras à nouveau saisir tes notes personnelles. Pour revenir, l’établissement devra t’inviter de nouveau.`
            : liaisonARevoquer
            ? `La liaison avec ${liaisonARevoquer.etablissement_nom} sera désactivée. L'historique des notes passées est conservé, mais les accès futurs du personnel sont immédiatement coupés.`
            : ""}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => dialogueRevocationRef.current?.close()}
            className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
          >
            Conserver la liaison
          </button>
          <button
            type="button"
            disabled={liaisonActive !== null}
            onClick={() => void revoquerLiaison()}
            className="min-h-10 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
          >
            {liaisonActive
              ? "Révocation…"
              : liaisonARevoquer && estDepartEleve(liaisonARevoquer)
                ? "Quitter l’établissement"
                : "Confirmer la révocation"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
