"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";

import { boutonNeutre } from "@/components/ui/boutons";
import {
  annulerDemande,
  apercuCode,
  demanderEntree,
  fetchMesDemandes,
  type ApercuClasse,
  type MaDemande,
} from "@/lib/api/code-classe";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const bouton = "min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60";

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

/**
 * L'élève saisit un code, vérifie la classe, puis demande à y entrer.
 * `codeInitial` vient du QR code : l'aperçu s'affiche seul, la demande reste à confirmer.
 */
export function RejoindreClasse({ codeInitial = null }: { codeInitial?: string | null }) {
  const t = useT();
  const [code, setCode] = useState(codeInitial ?? "");
  const [apercu, setApercu] = useState<ApercuClasse | null>(null);
  const [demandes, setDemandes] = useState<MaDemande[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const champ = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let actif = true;
    fetchMesDemandes()
      .then((liste) => {
        if (actif) setDemandes(liste);
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(messageErreur(t, cause));
      });
    return () => {
      actif = false;
    };
  }, [t]);

  useEffect(() => {
    if (!codeInitial) return;
    let actif = true;
    setEnvoi(true);
    apercuCode(codeInitial)
      .then((classe) => {
        if (actif) setApercu(classe);
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(messageErreur(t, cause));
      })
      .finally(() => {
        if (!actif) return;
        setEnvoi(false);
        // Actualiser la page ne relance pas la classe scannée.
        window.history.replaceState(null, "", window.location.pathname);
      });
    return () => {
      actif = false;
    };
  }, [codeInitial, t]);

  useEffect(() => {
    if (apercu) confirmation.current?.focus();
  }, [apercu]);

  async function executer(action: () => Promise<string>, enCasDErreur?: () => void) {
    setEnvoi(true);
    setErreur(null);
    setAnnonce("");
    try {
      setAnnonce(await action());
    } catch (cause) {
      setErreur(messageErreur(t, cause));
      enCasDErreur?.();
    } finally {
      setEnvoi(false);
    }
  }

  function chercher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void executer(
      async () => {
        setApercu(await apercuCode(code));
        return "";
      },
      () => champ.current?.focus(),
    );
  }

  return (
    <section
      aria-labelledby="rejoindre-classe-titre"
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
          <KeyRound aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <h2 id="rejoindre-classe-titre" className="text-2xl font-bold">
            {t("Rejoindre ma classe avec un code")}
          </h2>
          <p className="text-sm text-slate-600">{t("Votre établissement ou votre professeur principal vous donne ce code.")}</p>
        </div>
      </div>

      <p role="status" className={annonce ? "text-sm font-medium text-emerald-800" : "sr-only"}>
        {t(annonce)}</p>
      {erreur ? (
        <p id="code-classe-erreur" role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {t(erreur)}</p>
      ) : null}

      {apercu ? (
        <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
          <h3 ref={confirmation} tabIndex={-1} className="font-semibold text-slate-900">
            {apercu.classe_nom} — {apercu.etablissement_nom} ({apercu.ville})
          </h3>
          <p className="text-sm text-slate-700">
            {t("Si votre demande est acceptée, l’administration et les professeurs de la classe verront votre nom, votre e-mail et vos notes officielles, et pourront en saisir. Vos carnets et vos notes personnelles restent privés. Vous pourrez quitter l’établissement à tout moment.")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={envoi}
              className={`${bouton} bg-indigo-900 text-white hover:bg-indigo-700`}
              onClick={() =>
                void executer(async () => {
                  await demanderEntree(code);
                  setApercu(null);
                  setCode("");
                  setDemandes(await fetchMesDemandes());
                  return t("Demande envoyée. Vous entrerez dans la classe dès qu’elle sera acceptée.");
                })
              }
            >
              {t("J’accepte et je demande à entrer")}
            </button>
            <button
              type="button"
              className={boutonNeutre}
              onClick={() => {
                setApercu(null);
                setErreur(null);
                requestAnimationFrame(() => champ.current?.focus());
              }}
            >
              {t("Ce n’est pas ma classe")}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={chercher} className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="code-classe" className="mb-1.5 block text-sm font-medium text-slate-700">
              {t("Code de la classe (8 caractères)")}
            </label>
            <input
              ref={champ}
              id="code-classe"
              name="code"
              required
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={code}
              aria-invalid={erreur ? true : undefined}
              aria-describedby={erreur ? "code-classe-erreur" : undefined}
              onChange={(event) => {
                setCode(event.target.value);
                setErreur(null);
              }}
              className="min-h-11 w-48 rounded-xl border border-slate-400 bg-white px-3 py-2 font-mono text-lgst text-slate-900"
            />
          </div>
          <button type="submit" disabled={envoi} className={`${bouton} bg-indigo-900 text-white hover:bg-indigo-700`}>
            {t("Voir la classe")}
          </button>
        </form>
      )}

      {demandes.length > 0 ? (
        <ul aria-label={t("Mes demandes")} className="divide-y divide-slate-200 rounded-xl border border-slate-200">
          {demandes.map((demande) => (
            <li key={demande.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <span className="text-slate-900">
                <strong>{demande.classe_nom}</strong> — {demande.etablissement_nom} :{" "}
                {demande.statut === "en_attente" ? t("en attente de validation") : t("refusée")}
              </span>
              {demande.statut === "en_attente" ? (
                <button
                  type="button"
                  disabled={envoi}
                  className={`${bouton} border border-slate-300 text-slate-800 hover:bg-slate-50`}
                  onClick={() =>
                    void executer(async () => {
                      await annulerDemande(demande.id);
                      setDemandes((liste) => liste.filter((d) => d.id !== demande.id));
                      champ.current?.focus();
                      return t("Demande annulée.");
                    })
                  }
                >
                  {t("Annuler")}{" "}<span className="sr-only">{t("la demande pour {0}", demande.classe_nom)}</span>
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
