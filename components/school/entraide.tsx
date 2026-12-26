"use client";

import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { BadgeCheck, CheckCircle2, EyeOff, Flag, HandHeart, MessageCircle, Send, ThumbsUp, Trash2 } from "lucide-react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonAction, boutonErreur, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import {
  confirmerReponse,
  demanderEntraide,
  fetchEntraide,
  garderEntraide,
  marquerUtile,
  repondreEntraide,
  retirerEntraide,
  signalerEntraide,
  type Entraide as Donnees,
  type QuestionEntraide,
  type ReponseEntraide,
} from "@/lib/api/entraide";
import { useT } from "@/lib/langue/contexte";
import { quand } from "@/lib/suivi/nouveautes";

const FILTRES = [
  { id: "toutes", label: "Toutes" },
  { id: "attente", label: "Sans réponse" },
  { id: "miennes", label: "Mes questions" },
] as const;
type Filtre = (typeof FILTRES)[number]["id"];
type Agir = (action: () => Promise<void>) => Promise<boolean>;

const champ =
  "w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 [field-sizing:content] placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";
const discret =
  "ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-700 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-700 disabled:opacity-60";

const enAttente = (q: QuestionEntraide) => q.etat === "visible" && !q.reponses.some((r) => r.etat === "visible");
const aVerifier = (q: QuestionEntraide) => [q, ...q.reponses].some((m) => m.etat === "verification" && !m.de_moi);

/** Questions et réponses d'une classe. Sans `classeId` : celles de l'élève connecté. */
export function Entraide({ classeId, onChange }: { classeId?: string; onChange?: () => void }) {
  const t = useT();
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [filtre, setFiltre] = useState<Filtre>("toutes");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const texteErreur = useCallback(
    (cause: unknown) => (cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.")),
    [t],
  );
  const charger = useCallback(async () => {
    setDonnees(await fetchEntraide(classeId));
    setErreur(null);
  }, [classeId]);
  useEffect(() => {
    charger().catch((cause) => setErreur(texteErreur(cause)));
  }, [charger, texteErreur]);

  const agir: Agir = async (action) => {
    if (envoi) return false;
    setEnvoi(true);
    setErreur(null);
    try {
      await action();
    } catch (cause) {
      setErreur(texteErreur(cause));
      setEnvoi(false);
      return false;
    }
    // L'action est faite : une relecture en échec ne pousse pas à recommencer.
    await charger().catch((cause) => setErreur(texteErreur(cause)));
    onChange?.();
    setEnvoi(false);
    return true;
  };

  const alerte = erreur ? (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
      <p className="min-w-0 flex-1">{t(erreur)}</p>
      <button className={boutonErreur} onClick={() => void charger().catch((cause) => setErreur(texteErreur(cause)))} type="button">
        {t("Actualiser")}
      </button>
    </div>
  ) : null;

  if (!donnees) return alerte ?? <p className="text-sm text-slate-700" role="status">{t("Chargement de l’entraide…")}</p>;
  if (donnees.classes.length === 0) {
    return (
      <p className="rounded-3xl bg-indigo-50 p-8 text-center">
        <HandHeart aria-hidden="true" className="mx-auto mb-3 h-10 w-10 text-indigo-700" />
        {t("Rejoignez votre classe avec le code du professeur pour demander de l’aide à vos camarades.")}
      </p>
    );
  }

  const { adulte, classes, questions } = donnees;
  const ouvertes = classes.filter((c) => c.ouverte);
  const visibles = questions.filter((q) =>
    filtre === "attente" ? enAttente(q) : filtre === "miennes" ? q.de_moi : true,
  );
  // Chez l'adulte, ce qui attend une décision passe en premier.
  if (adulte) visibles.sort((a, b) => Number(aVerifier(b)) - Number(aVerifier(a)));

  return (
    <div className="space-y-6">
      {alerte}
      {!adulte && ouvertes.length ? <Demander agir={agir} classes={ouvertes} envoi={envoi} /> : null}
      <p className="flex items-start gap-3 rounded-2xl bg-indigo-50 p-4 text-sm">
        <HandHeart aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" />
        {adulte
          ? t("Vous lisez tout ce que les élèves écrivent ici. Un message signalé leur est caché jusqu’à votre décision.")
          : t("Expliquez comment faire, pas seulement le résultat. Vos professeurs lisent aussi cette page.")}
      </p>
      {questions.length ? (
        <div aria-label={t("Choisir les questions à voir")} className="flex flex-wrap gap-2" role="group">
          {FILTRES.filter((f) => !adulte || f.id !== "miennes").map((f) => (
            <button
              aria-pressed={filtre === f.id}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 aria-pressed:border-indigo-900 aria-pressed:bg-indigo-900 aria-pressed:text-white"
              key={f.id}
              onClick={() => setFiltre(f.id)}
              type="button"
            >
              {t(f.label)}
            </button>
          ))}
        </div>
      ) : null}
      {visibles.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-slate-300 p-8 text-center text-slate-700">
          <MessageCircle aria-hidden="true" className="mx-auto mb-3 h-9 w-9 text-indigo-700" />
          {questions.length
            ? t("Aucune question ici.")
            : adulte
              ? t("Les élèves n’ont pas encore posé de question.")
              : t("Aucune question pour l’instant. Posez la première !")}
        </p>
      ) : (
        <ul className="space-y-4">
          {visibles.map((q) => (
            <Question
              adulte={adulte}
              agir={agir}
              classe={classes.length > 1 ? classes.find((c) => c.id === q.classe_id)?.nom : undefined}
              envoi={envoi}
              key={q.id}
              ouverte={ouvertes.some((c) => c.id === q.classe_id)}
              q={q}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function Demander({ classes, envoi, agir }: { classes: Donnees["classes"]; envoi: boolean; agir: Agir }) {
  const t = useT();
  const id = useId();
  const [classeId, setClasseId] = useState(classes[0].id);
  const [matiereId, setMatiereId] = useState("");
  const [texte, setTexte] = useState("");
  const classe = classes.find((c) => c.id === classeId) ?? classes[0];

  async function envoyer(event: FormEvent) {
    event.preventDefault();
    if (await agir(() => demanderEntraide(classe.id, matiereId, texte.trim()))) {
      setTexte("");
      setMatiereId("");
    }
  }

  return (
    <form aria-labelledby={`${id}-titre`} className="space-y-5 rounded-3xl bg-sable p-5 sm:p-7" onSubmit={envoyer}>
      <h2 className="text-2xl font-bold" id={`${id}-titre`}>{t("Qu’est-ce qui vous bloque ?")}</h2>
      {classes.length > 1 ? (
        <label className="block font-semibold">
          {t("Classe")}
          <select
            className="mt-1 block min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 text-base font-normal sm:w-auto"
            onChange={(e) => {
              setClasseId(e.target.value);
              setMatiereId("");
            }}
            value={classe.id}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.nom}</option>
            ))}
          </select>
        </label>
      ) : null}
      <fieldset>
        <legend className="font-semibold">{t("Matière")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {classe.matieres.map((m) => (
            <label
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-transparent bg-white py-1.5 pl-2 pr-3 text-sm font-semibold has-[:checked]:border-indigo-900 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-900"
              key={m.id}
            >
              <input
                checked={matiereId === m.id}
                className="sr-only"
                name={`${id}-matiere`}
                onChange={() => setMatiereId(m.id)}
                required
                type="radio"
                value={m.id}
              />
              <PastilleMatiere nom={m.nom} petite />
              {t(m.nom)}
              {matiereId === m.id ? <CheckCircle2 aria-hidden="true" className="h-4 w-4" /> : null}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block font-semibold">
        {t("Votre question")}
        <textarea
          className={`mt-1 min-h-24 ${champ}`}
          maxLength={1000}
          onChange={(e) => setTexte(e.target.value)}
          placeholder={t("Exemple : je ne comprends pas comment simplifier 6/8.")}
          required
          value={texte}
        />
      </label>
      <button className={boutonPrincipal} disabled={envoi || !matiereId || !texte.trim()} type="submit">
        <Send aria-hidden="true" className="h-4 w-4" />
        {envoi ? t("Envoi…") : t("Demander à la classe")}
      </button>
    </form>
  );
}

function Question({
  q, classe, ouverte, adulte, envoi, agir,
}: {
  q: QuestionEntraide;
  classe?: string;
  ouverte: boolean;
  adulte: boolean;
  envoi: boolean;
  agir: Agir;
}) {
  const t = useT();
  const [redige, setRedige] = useState(false);
  const [texte, setTexte] = useState("");

  async function repondre(event: FormEvent) {
    event.preventDefault();
    if (await agir(() => repondreEntraide(q.id, texte.trim()))) {
      setTexte("");
      setRedige(false);
    }
  }
  const moderation = <Moderation adulte={adulte} agir={agir} envoi={envoi} m={q} ouverte={ouverte} question />;

  return (
    <li className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <PastilleMatiere nom={q.matiere} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-700">
            <strong className="font-bold text-indigo-900">{t(q.matiere)}</strong>{" "}
            {t("{0}, {1}", q.de_moi ? t("Vous") : q.auteur || t("Un camarade"), quand(q.le, undefined, t))}
            {classe ? `, ${classe}` : ""}
          </p>
          <p className="mt-1 whitespace-pre-line break-words text-lg font-semibold">{q.texte}</p>
        </div>
      </div>
      {q.etat === "visible" ? null : moderation}
      {q.reponses.length ? (
        <ul className="mt-4 space-y-2 sm:pl-12">
          {q.reponses.map((r) => (
            <Reponse adulte={adulte} agir={agir} envoi={envoi} key={r.id} ouverte={ouverte} q={q} r={r} />
          ))}
        </ul>
      ) : null}
      {ouverte && q.etat === "visible" ? (
        <div className="mt-4 sm:pl-12">
          {redige ? (
            <form className="space-y-3" onSubmit={repondre}>
              <label className="block font-semibold">
                {t("Votre réponse")}
                <textarea autoFocus className={`mt-1 min-h-20 ${champ}`} maxLength={1000} onChange={(e) => setTexte(e.target.value)} required value={texte} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button className={boutonPrincipal} disabled={envoi || !texte.trim()} type="submit">
                  <Send aria-hidden="true" className="h-4 w-4" />
                  {envoi ? t("Envoi…") : t("Envoyer la réponse")}
                </button>
                <button className={boutonNeutre} onClick={() => setRedige(false)} type="button">{t("Annuler")}</button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button className={boutonAction} onClick={() => setRedige(true)} type="button">
                <MessageCircle aria-hidden="true" className="h-4 w-4" />
                {q.de_moi ? t("Ajouter une précision") : t("Répondre")}
              </button>
              {moderation}
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}

function Reponse({
  r, q, ouverte, adulte, envoi, agir,
}: {
  r: ReponseEntraide;
  q: QuestionEntraide;
  ouverte: boolean;
  adulte: boolean;
  envoi: boolean;
  agir: Agir;
}) {
  const t = useT();
  const active = ouverte && r.etat === "visible";
  const moderation = <Moderation adulte={adulte} agir={agir} envoi={envoi} m={r} ouverte={ouverte} />;
  return (
    <li className={`rounded-2xl p-4 ${r.utile || r.confirmee ? "bg-sauge" : "bg-indigo-50"}`}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-800">
        <strong className="font-bold">{r.de_moi ? t("Vous") : r.auteur || t("Un camarade")}</strong>
        {r.du_personnel ? <Badge>{t("Professeur ou direction")}</Badge> : null}
        {r.nouvelle ? <Badge>{t("Nouveau")}</Badge> : null}
        <span>{quand(r.le, undefined, t)}</span>
      </p>
      <p className="mt-1 whitespace-pre-line break-words">{r.texte}</p>
      {r.utile || r.confirmee ? (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold text-sauge-fonce">
          {r.confirmee ? (
            <li className="flex items-center gap-1.5">
              <BadgeCheck aria-hidden="true" className="h-5 w-5" />
              {t("Confirmée par le professeur")}
            </li>
          ) : null}
          {r.utile ? (
            <li className="flex items-center gap-1.5">
              <ThumbsUp aria-hidden="true" className="h-4 w-4" />
              {t("Cette réponse a aidé")}
            </li>
          ) : null}
        </ul>
      ) : null}
      {active ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {q.de_moi && !r.de_moi ? (
            <button className={boutonNeutre} disabled={envoi} onClick={() => void agir(() => marquerUtile(r.id, !r.utile))} type="button">
              <ThumbsUp aria-hidden="true" className="h-4 w-4" />
              {r.utile ? t("Ne plus marquer") : t("Ça m’a aidé")}
            </button>
          ) : null}
          {q.peut_confirmer ? (
            <button className={boutonNeutre} disabled={envoi} onClick={() => void agir(() => confirmerReponse(r.id, !r.confirmee))} type="button">
              <BadgeCheck aria-hidden="true" className="h-4 w-4" />
              {r.confirmee ? t("Ne plus confirmer") : t("Confirmer cette réponse")}
            </button>
          ) : null}
          {moderation}
        </div>
      ) : (
        moderation
      )}
    </li>
  );
}

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="rounded-full bg-indigo-900 px-2 py-0.5 text-xs font-bold text-white">{children}</span>
);

/** Signaler, retirer, ou décider d'un message signalé. */
function Moderation({
  m, question = false, ouverte, adulte, envoi, agir,
}: {
  m: QuestionEntraide | ReponseEntraide;
  question?: boolean;
  ouverte: boolean;
  adulte: boolean;
  envoi: boolean;
  agir: Agir;
}) {
  const t = useT();
  const decide = adulte && !m.de_moi;
  const demander = (texte: string, action: () => Promise<void>) => {
    if (window.confirm(texte)) void agir(action);
  };
  const retirer = () =>
    demander(
      question ? t("Retirer cette question et ses réponses ?") : t("Retirer ce message ?"),
      () => retirerEntraide(m.id),
    );

  if (m.etat === "retire") {
    return (
      <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <EyeOff aria-hidden="true" className="h-4 w-4 shrink-0" />
        {t("Retiré : les élèves de la classe ne le voient plus.")}
      </p>
    );
  }
  if (m.etat === "verification") {
    return (
      <div className="mt-3 space-y-3 rounded-2xl bg-terre p-4 text-sm">
        <p className="flex items-start gap-2 font-semibold">
          <Flag aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {decide
            ? t("Ce message a été signalé. Il est caché aux élèves.")
            : t("Ce message a été signalé. Il est caché jusqu’à la décision d’un adulte de l’école.")}
        </p>
        {decide && ouverte ? (
          <div className="flex flex-wrap gap-2">
            <button className={boutonPrincipal} disabled={envoi} onClick={retirer} type="button">
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              {t("Retirer")}
            </button>
            <button className={boutonNeutre} disabled={envoi} onClick={() => void agir(() => garderEntraide(m.id))} type="button">
              {t("Garder, rien de grave")}
            </button>
          </div>
        ) : null}
      </div>
    );
  }
  if (!ouverte) return null;
  if (m.de_moi || adulte) {
    return (
      <button className={discret} disabled={envoi} onClick={retirer} type="button">
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        {t("Retirer")}
      </button>
    );
  }
  return (
    <button
      className={discret}
      disabled={envoi}
      onClick={() =>
        demander(t("Signaler ce message ? Il sera caché, puis un adulte de l’école le lira. Votre nom ne sera pas montré."), () =>
          signalerEntraide(m.id),
        )
      }
      type="button"
    >
      <Flag aria-hidden="true" className="h-4 w-4" />
      {t("Signaler")}
    </button>
  );
}
