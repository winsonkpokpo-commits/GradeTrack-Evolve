"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, XCircle } from "lucide-react";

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
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";
import { parLocale } from "@/lib/langue/formats";

type SchoolConsentPanelProps = {
  mode: "eleve" | "personnel";
};

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : t("Une erreur inattendue est survenue. Réessayez.");
}

function versDateLocaleInput(date: Date): string {
  const decalage = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - decalage).toISOString().slice(0, 16);
}

function dateExpirationParDefaut(): string {
  return versDateLocaleInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
}

const dateLongue = parLocale((locale) => new Intl.DateTimeFormat(locale, { dateStyle: "long" }));

const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

function estDepartEleve(liaison: LiaisonScolaire): boolean {
  return liaison.can_quit && !liaison.can_revoke;
}

const nomEleve = (l: LiaisonScolaire) => [l.eleve_prenom, l.eleve_nom].filter(Boolean).join(" ");
const ecoleEtClasse = (l: LiaisonScolaire) => [l.classe_nom, l.etablissement_nom].filter(Boolean).join(", ");

export function SchoolConsentPanel({ mode }: SchoolConsentPanelProps) {
  const t = useT();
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
      setErreur(messageErreur(t, cause));
    } finally {
      setChargement(false);
    }
  }, [mode, t]);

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
      setErreur(t("Sélectionnez une classe et complétez les champs requis."));
      return;
    }

    const expirationIso = new Date(expirationLocale);
    if (Number.isNaN(expirationIso.getTime())) {
      setErreur(t("Choisissez une date d’expiration valide."));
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
        t("Invitation envoyée. La liaison ne sera active qu’après acceptation par l’élève."),
      );
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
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
        t("Invitation acceptée. Votre liaison scolaire est maintenant active."),
      );
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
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
      setStatut(t("Invitation annulée."));
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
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
          t("Tu as quitté cet établissement. Il n’a plus accès à tes résultats ; tu gardes tout ton historique."),
        );
      } else {
        await revoquerLiaisonScolaire(liaison.id);
        setStatut(
          t("Liaison scolaire révoquée. Les accès futurs du personnel sont suspendus."),
        );
      }
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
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
          className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7"
        >
          <div>
            <h2
              id="school-consent-title"
              className="text-2xl font-bold"
            >
              {t("C’est vous qui décidez")}
            </h2>
            <p className="mt-2 max-w-prose text-indigo-50">
              {t("Une invitation ne donne aucun accès à vos données. L’école voit vos résultats seulement si vous acceptez, et vous pouvez la quitter à tout moment.")}
            </p>
          </div>
        </section>
      ) : consultation ? (
        <p className="rounded-2xl border border-slate-300 bg-slate-50 p-4 text-sm font-medium text-slate-800">
          {t("Votre fonction de surveillant général permet de consulter les invitations et les liaisons, sans les modifier.")}
        </p>
      ) : (
        <section
          aria-labelledby="create-school-invitation-title"
          className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
        >
          <div className="flex items-center gap-2.5">
            <div>
              <h2
                id="create-school-invitation-title"
                className="text-2xl font-bold"
              >
                {t("Inviter un élève")}
              </h2>
              <p className="text-sm text-slate-700">
                {t("L’élève rejoint la classe seulement après avoir accepté.")}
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
                {t("Classe")}
              </label>
              <select
                id="school-invitation-class"
                name="classe_id"
                required
                defaultValue=""
                className={inputClass}
              >
                <option value="" disabled>
                  {t("Sélectionnez une classe")}
                </option>
                {classes.filter((classe) => !classe.annee_close).map((classe) => (
                  <option key={classe.id} value={classe.id}>
                    {classe.nom}, {classe.etablissement_nom} ({classe.niveau}
                    {classe.annee_scolaire ? `, ${classe.annee_scolaire}` : ""})
                  </option>
                ))}
              </select>
              {classes.length === 0 && !chargement && !erreur ? (
                <p className="mt-2 text-sm text-slate-700">
                  {t("Aucune classe ne vous est actuellement attribuée pour la gestion.")}
                </p>
              ) : null}
            </div>
            <div>
              <label
                htmlFor="school-invitation-email"
                className="mb-1.5 block text-sm font-medium text-slate-800"
              >
                {t("Adresse e-mail de l’élève")}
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
                {t("Valable jusqu’au")}
              </label>
              <input
                id="school-invitation-expiration"
                name="expire_le"
                type="datetime-local"
                // Le serveur est à l’heure UTC : la valeur de l’appareil fait foi.
                suppressHydrationWarning
                min={versDateLocaleInput(new Date(Date.now() + 60_000))}
                required
                value={expiration}
                onChange={(event) => setExpiration(event.target.value)}
                className={inputClass}
              />
              <p className="mt-1 text-sm text-slate-700">
                {t("30 jours si vous ne changez rien.")}
              </p>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={enregistrement}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-900 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
              >
                {enregistrement ? t("Envoi en cours…") : t("Envoyer l’invitation")}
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
          {t(erreur)}</p>
      ) : null}
      {statut ? (
        <p
          role="status"
          className="rounded-xl bg-sauge p-4 text-sm font-medium text-indigo-900"
        >
          {statut}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Invitations */}
        <section
          aria-labelledby="school-invitations-title"
          className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <div>
              <h2
                id="school-invitations-title"
                className="text-2xl font-bold"
              >
                {mode === "eleve"
                  ? t("Invitations reçues")
                  : t("Invitations en attente")}
              </h2>
              <p className="text-sm text-slate-700">
                {mode === "eleve"
                  ? t("Vérifiez l’établissement et la classe avant d’accepter.")
                  : t("Les invitations expirées ou déjà traitées ne sont pas affichées.")}
              </p>
            </div>
          </div>

          {chargement ? (
            <p className="text-slate-700">
              {t("Chargement des invitations…")}
            </p>
          ) : invitations.length === 0 ? (
            <p className="text-slate-700">
              {t("Aucune invitation en attente.")}
            </p>
          ) : (
            <ul className="space-y-3">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4"
                >
                  <div>
                    <h3 className="break-words text-lg font-bold">
                      {invitation.classe_nom}, {invitation.etablissement_nom}
                    </h3>
                    <p className="mt-1 text-sm text-slate-700">
                      {t("Adresse invitée : {0}", invitation.email_invite)}
                    </p>
                    <p className="mt-0.5 text-sm text-slate-700">
                      {t("Expire le {0}", dateLongue(t).format(new Date(invitation.expire_le)))}
                    </p>
                  </div>
                  {mode === "eleve" ? (
                    <button
                      type="button"
                      disabled={invitationActive === invitation.id}
                      onClick={() => void accepterInvitation(invitation)}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 self-start rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {invitationActive === invitation.id
                        ? t("Acceptation…")
                        : t("Accepter l’invitation")}
                    </button>
                  ) : consultation ? null : (
                    <button
                      type="button"
                      disabled={invitationActive === invitation.id}
                      onClick={() => ouvrirConfirmation(invitation)}
                      aria-label={t("Annuler l’invitation pour {0}, classe {1}", invitation.email_invite, invitation.classe_nom)}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 self-start rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("Annuler l’invitation")}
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
          className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <div>
              <h2
                id="school-liaisons-title"
                className="text-2xl font-bold"
              >
                {mode === "eleve"
                  ? t("Mes écoles")
                  : t("Élèves inscrits")}
              </h2>
              <p className="text-sm text-slate-700">
                {mode === "eleve"
                  ? t("Elles voient vos résultats scolaires.")
                  : t("Ils ont accepté l’invitation ou rejoint la classe.")}
              </p>
            </div>
          </div>

          {chargement ? (
            <p className="text-slate-700">
              {t("Chargement des liaisons…")}
            </p>
          ) : liaisons.length === 0 ? (
            <p className="text-slate-700">
              {t("Aucune liaison scolaire active.")}
            </p>
          ) : (
            <ul className="space-y-3">
              {liaisons.map((liaison) => (
                <li
                  key={liaison.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="break-words text-lg font-bold">{mode === "personnel" && nomEleve(liaison) ? nomEleve(liaison) : ecoleEtClasse(liaison)}</h3>
                      {mode === "personnel" && nomEleve(liaison) ? (
                        <p className="text-slate-700">{ecoleEtClasse(liaison)}</p>
                      ) : null}
                      {liaison.date_debut ? (
                        <p className="mt-0.5 text-sm text-slate-700">
                          {t("Depuis le {0}", dateLongue(t).format(new Date(liaison.date_debut)))}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {!consultation && (liaison.can_revoke || liaison.can_quit) ? (
                    <button
                      type="button"
                      disabled={liaisonActive === liaison.id}
                      onClick={() => ouvrirConfirmationRevocation(liaison)}
                      aria-label={
                        estDepartEleve(liaison)
                          ? t("Quitter {0}", liaison.etablissement_nom)
                          : t("Révoquer la liaison avec {0}{1}", liaison.etablissement_nom, liaison.eleve_nom ? t(" pour {0}", liaison.eleve_nom) : "")
                      }
                      className="inline-flex min-h-11 items-center justify-center self-start rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      {liaisonActive === liaison.id
                        ? t("Révocation…")
                        : estDepartEleve(liaison)
                          ? t("Quitter cet établissement")
                          : t("Révoquer la liaison")}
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
            {t("Annuler cette invitation ?")}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            {invitationAAnnuler
              ? t("L’invitation pour {0} dans la classe {1} ne pourra plus être acceptée.", invitationAAnnuler.email_invite, invitationAAnnuler.classe_nom)
              : ""}
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => dialogueRef.current?.close()}
              className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
            >
              {t("Garder l’invitation")}
            </button>
            <button
              type="button"
              disabled={invitationActive !== null}
              onClick={() => void annulerInvitation()}
              className="min-h-11 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
            >
              {t("Confirmer l’annulation")}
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
            ? t("Quitter cet établissement ?")
            : t("Révoquer cette liaison scolaire ?")}
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          {liaisonARevoquer && estDepartEleve(liaisonARevoquer)
            ? t("{0} n’aura plus accès à tes résultats. Tu gardes toutes tes notes, et tu pourras à nouveau saisir tes notes personnelles. Pour revenir, l’établissement devra t’inviter de nouveau.", liaisonARevoquer.etablissement_nom)
            : liaisonARevoquer
            ? t("La liaison avec {0} sera désactivée. L'historique des notes passées est conservé, mais les accès futurs du personnel sont immédiatement coupés.", liaisonARevoquer.etablissement_nom)
            : ""}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => dialogueRevocationRef.current?.close()}
            className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
          >
            {t("Conserver la liaison")}
          </button>
          <button
            type="button"
            disabled={liaisonActive !== null}
            onClick={() => void revoquerLiaison()}
            className="min-h-11 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
          >
            {liaisonActive
              ? t("Révocation…")
              : liaisonARevoquer && estDepartEleve(liaisonARevoquer)
                ? t("Quitter l’établissement")
                : t("Confirmer la révocation")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
