"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Flag, Lock, MessageCircle, Send } from "lucide-react";

import { annoncerLecture } from "@/components/messagerie/non-lus";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import {
  envoyerMessage,
  fetchConversations,
  fetchMessages,
  signalerMessage,
  type Conversation,
  type Message,
} from "@/lib/api/messagerie";
import { quand } from "@/lib/suivi/nouveautes";

const ACTUALISATION = 20_000;
const LIENS: Record<string, string> = { pere: "père", mere: "mère", tuteur: "tuteur" };

const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.";
const heure = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const cle = (c: Conversation) => `${c.eleve_id}-${c.interlocuteur_id}`;
const enfant = (c: Conversation) => c.eleve_prenom || c.eleve_nom || "l’élève";
const personne = (c: Conversation) =>
  [c.prenom, c.nom?.toUpperCase()].filter(Boolean).join(" ") || (c.je_suis_professeur ? "Parent" : "Professeur");
const precision = (c: Conversation) =>
  c.je_suis_professeur
    ? `${LIENS[c.lien ?? ""] ?? "parent"} de ${[c.eleve_prenom, c.eleve_nom].filter(Boolean).join(" ") || "l’élève"}${c.classe ? `, ${c.classe}` : ""}`
    : [c.matieres.join(", "), `pour ${enfant(c)}`].filter(Boolean).join(", ");
const modeles = (c: Conversation) =>
  c.je_suis_professeur
    ? [
        "Bonjour, peut-on se parler ?",
        `Bonjour, le travail de ${enfant(c)} n’a pas été rendu.`,
        `Bonjour, ${enfant(c)} progresse bien, bravo !`,
      ]
    : [
        "Bonjour, peut-on se parler ?",
        `Bonjour, comment aider ${enfant(c)} à la maison ?`,
        `Bonjour, ${enfant(c)} ne pourra pas venir en cours demain.`,
      ];

/** Répète l'action tant que la page est affichée ; une coupure passagère ne dérange pas la lecture. */
function useActualisation(action: () => Promise<unknown>) {
  useEffect(() => {
    const minuterie = setInterval(() => {
      if (document.visibilityState === "visible") action().catch(() => undefined);
    }, ACTUALISATION);
    return () => clearInterval(minuterie);
  }, [action]);
}

function Avatar({ c }: { c: Conversation }) {
  if (!c.je_suis_professeur && c.matieres[0]) return <PastilleMatiere nom={c.matieres[0]} />;
  const initiales = [c.prenom, c.nom].map((x) => x?.[0] ?? "").join("").toUpperCase();
  return (
    <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-700 text-sm font-bold text-white">
      {initiales || "?"}
    </span>
  );
}

/** Échanges entre un professeur et un parent, au sujet d'un élève. */
export function Messagerie() {
  const [liste, setListe] = useState<Conversation[] | null>(null);
  const [choix, setChoix] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [brouillons, setBrouillons] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setListe(await fetchConversations());
    setErreur(null);
  }, []);
  useEffect(() => {
    charger().catch((cause) => setErreur(message(cause)));
  }, [charger]);
  useActualisation(charger);

  if (!liste) {
    return erreur ? (
      <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
        <p>{erreur}</p>
        <button
          className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-900"
          onClick={() => {
            setErreur(null);
            charger().catch((cause) => setErreur(message(cause)));
          }}
          type="button"
        >
          Réessayer
        </button>
      </div>
    ) : (
      <p className="text-sm text-slate-700" role="status">
        Chargement des messages…
      </p>
    );
  }

  if (liste.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-700">
        <MessageCircle aria-hidden="true" className="mx-auto mb-3 h-10 w-10 text-indigo-700" />
        Personne à qui écrire pour l’instant. Un échange est possible quand un parent lié à l’élève et un professeur de sa
        classe sont tous deux sur GradeTrack.
      </p>
    );
  }

  const choisie = liste.find((c) => cle(c) === choix) ?? null;
  const cherche = recherche.trim().toLowerCase();
  const visibles = liste.filter((c) => `${personne(c)} ${precision(c)}`.toLowerCase().includes(cherche));
  const groupes = [
    { titre: "Conversations", lignes: visibles.filter((c) => c.id) },
    { titre: "Écrire à", lignes: visibles.filter((c) => !c.id) },
  ].filter((g) => g.lignes.length);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[20rem_minmax(0,1fr)]">
      <div className={`space-y-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-card ${choisie ? "hidden md:block" : ""}`}>
        {liste.length > 8 ? (
          <input
            aria-label="Chercher un nom"
            className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 text-base text-slate-900"
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Chercher un nom"
            type="search"
            value={recherche}
          />
        ) : null}
        {groupes.length === 0 ? <p className="p-2 text-sm text-slate-700">Aucun nom ne correspond.</p> : null}
        {groupes.map((g) => (
          <section key={g.titre}>
            <h2 className="px-2 text-sm font-semibold text-slate-700">{g.titre}</h2>
            <ul className="mt-1 max-h-[30rem] space-y-1 overflow-y-auto">
              {g.lignes.map((c) => (
                <li key={cle(c)}>
                  <button
                    aria-current={cle(c) === choix ? "true" : undefined}
                    className="flex w-full items-start gap-3 rounded-xl p-2 text-left hover:bg-slate-100 aria-[current]:bg-indigo-50"
                    onClick={() => setChoix(cle(c))}
                    type="button"
                  >
                    <Avatar c={c} />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate font-semibold text-slate-900">{personne(c)}</span>
                      <span className="block text-slate-700">{precision(c)}</span>
                      {c.dernier ? (
                        <span className={`block truncate ${c.non_lus ? "font-semibold text-slate-900" : "text-slate-600"}`}>
                          {c.dernier.de_moi ? "Vous : " : ""}
                          {c.dernier.texte}
                        </span>
                      ) : null}
                    </span>
                    {c.non_lus ? (
                      <span className="rounded-full bg-indigo-700 px-2 py-0.5 text-xs font-bold text-white">
                        {c.non_lus}{" "}
                        <span className="sr-only">non lu{c.non_lus > 1 ? "s" : ""}</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {choisie ? (
        <Fil
          c={choisie}
          key={cle(choisie)}
          onChange={charger}
          onFermer={() => setChoix(null)}
          onTexte={(texte) => setBrouillons((b) => ({ ...b, [cle(choisie)]: texte }))}
          texte={brouillons[cle(choisie)] ?? ""}
        />
      ) : (
        <p className="hidden place-content-center rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-700 md:grid">
          <MessageCircle aria-hidden="true" className="mx-auto mb-3 h-10 w-10 text-indigo-700" />
          Choisissez une personne pour lire ou écrire.
        </p>
      )}
    </div>
  );
}

function Fil({
  c,
  texte,
  onTexte,
  onChange,
  onFermer,
}: {
  c: Conversation;
  texte: string;
  onTexte: (texte: string) => void;
  onChange: () => Promise<void>;
  onFermer: () => void;
}) {
  const [messages, setMessages] = useState<Message[] | null>(c.id ? null : []);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const saisie = useRef<HTMLTextAreaElement>(null);
  const monte = useRef(true);
  const nonLus = useRef(c.non_lus);
  nonLus.current = c.non_lus;

  const lire = useCallback(
    async (id: string | null) => {
      if (!id) return;
      const recus = await fetchMessages(id);
      if (!monte.current) return;
      setMessages(recus);
      // La lecture vient de les marquer lus : la liste et les compteurs suivent.
      if (nonLus.current) {
        annoncerLecture();
        await onChange();
      }
    },
    [onChange],
  );
  const relire = useCallback(() => lire(c.id), [lire, c.id]);

  useEffect(() => {
    monte.current = true;
    titre.current?.focus();
    return () => {
      monte.current = false;
    };
  }, []);
  useEffect(() => {
    relire().catch((cause) => monte.current && setErreur(message(cause)));
  }, [relire]);
  useActualisation(relire);

  // Le dernier message est visible à l'ouverture et à chaque arrivée.
  const dernier = messages?.at(-1)?.id;
  useEffect(() => {
    if (zone.current) zone.current.scrollTop = zone.current.scrollHeight;
  }, [dernier]);

  async function envoyer(event: FormEvent) {
    event.preventDefault();
    if (!texte.trim() || envoi) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const id = await envoyerMessage(c.eleve_id, c.interlocuteur_id, texte.trim());
      // Vidé dès l'envoi réussi : une relecture en échec ne pousse pas à renvoyer.
      onTexte("");
      await Promise.all([lire(id), onChange()]);
    } catch (cause) {
      if (monte.current) setErreur(message(cause));
    } finally {
      if (monte.current) setEnvoi(false);
    }
  }

  async function signaler(m: Message) {
    if (
      !window.confirm(
        "Signaler ce message à la direction ? Elle lira ce message et les 3 qui le précèdent, rien d’autre.",
      )
    )
      return;
    setErreur(null);
    try {
      await signalerMessage(m.id);
      setMessages((l) => l && l.map((x) => (x.id === m.id ? { ...x, signale: true } : x)));
    } catch (cause) {
      setErreur(message(cause));
    }
  }

  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-card">
      <div className="flex items-center gap-3 border-b border-slate-200 p-3">
        <button
          aria-label="Retour à la liste"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-slate-100 md:hidden"
          onClick={onFermer}
          type="button"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <Avatar c={c} />
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-slate-900 focus:outline-none" ref={titre} tabIndex={-1}>
            {personne(c)}
          </h2>
          <p className="text-sm text-slate-700">{precision(c)}</p>
        </div>
      </div>

      <div
        aria-label="Messages"
        className="h-[26rem] max-h-[55dvh] space-y-2 overflow-y-auto bg-slate-50 p-4"
        ref={zone}
        role="log"
        tabIndex={0}
      >
        {messages === null ? (
          erreur ? null : (
            <p className="text-sm text-slate-700">Chargement…</p>
          )
        ) : messages.length === 0 ? (
          <p className="mx-auto max-w-sm pt-8 text-center text-sm text-slate-700">
            <Lock aria-hidden="true" className="mx-auto mb-2 h-6 w-6" />
            Vous seuls lisez cet échange. La direction ne voit que les messages signalés.
          </p>
        ) : (
          messages.map((m, i) => {
            const jour = quand(m.le);
            return (
              <div key={m.id}>
                {i === 0 || quand(messages[i - 1].le) !== jour ? (
                  <p className="py-2 text-center text-xs font-semibold text-slate-600">{jour}</p>
                ) : null}
                <div className={`flex flex-col ${m.de_moi ? "items-end" : "items-start"}`}>
                  <p
                    className={`max-w-[85%] whitespace-pre-line break-words rounded-2xl px-4 py-2 text-base ${
                      m.de_moi ? "rounded-br-sm bg-indigo-700 text-white" : "rounded-bl-sm border border-slate-300 bg-white text-slate-900"
                    }`}
                  >
                    <span className="sr-only">{m.de_moi ? "Vous : " : `${personne(c)} : `}</span>
                    {m.texte}
                  </p>
                  <p className="flex items-center gap-2 text-xs text-slate-600">
                    <time dateTime={m.le}>{heure(m.le)}</time>
                    {m.de_moi ? null : m.signale ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-red-800">
                        <Flag aria-hidden="true" className="h-3 w-3" />
                        Signalé
                      </span>
                    ) : (
                      <button
                        aria-label={`Signaler le message : ${m.texte.slice(0, 40)}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 hover:bg-slate-50"
                        onClick={() => void signaler(m)}
                        type="button"
                      >
                        Signaler
                      </button>
                    )}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {erreur ? (
        <p className="border-t border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {erreur}
        </p>
      ) : null}

      {c.ouverte ? (
        <form className="space-y-3 border-t border-slate-200 p-3" onSubmit={(e) => void envoyer(e)}>
          {texte ? null : (
            <div aria-label="Messages prêts" className="flex flex-wrap gap-2" role="group">
              {modeles(c).map((m) => (
                <button
                  className="min-h-11 rounded-2xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-left text-sm font-medium text-indigo-900 hover:bg-indigo-100"
                  key={m}
                  onClick={() => {
                    onTexte(m);
                    saisie.current?.focus();
                  }}
                  type="button"
                >
                  {m}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              aria-label="Votre message"
              className="max-h-40 min-h-12 flex-1 resize-none rounded-xl border border-slate-400 bg-white px-3 py-2.5 text-base text-slate-900 [field-sizing:content]"
              maxLength={1000}
              onChange={(e) => onTexte(e.target.value)}
              placeholder="Votre message"
              ref={saisie}
              rows={1}
              value={texte}
            />
            <button
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              disabled={envoi || !texte.trim()}
              type="submit"
            >
              <Send aria-hidden="true" className="h-4 w-4" />
              {envoi ? "Envoi…" : "Envoyer"}
            </button>
          </div>
        </form>
      ) : (
        <p className="flex items-center gap-2 border-t border-slate-200 p-4 text-sm text-slate-700">
          <Lock aria-hidden="true" className="h-4 w-4 shrink-0" />
          Lecture seule : ce professeur ou ce parent n’est plus lié à l’élève.
        </p>
      )}
    </section>
  );
}
