"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { BookOpen, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, FileUp, Home, Sparkles } from "lucide-react";

import { CoursClassePanel } from "@/components/school/cours-classe-panel";
import { PhotosCours, photosPretes, texteDesPages, usePhotosCours } from "@/components/carnet/photos-cours";
import { PastilleMatiere, styleMatiere } from "@/components/school/pastille-matiere";
import { ApercuLien } from "@/components/ui/apercu-lien";
import { boutonAction, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import {
  ajouterDocument,
  enregistrerCahier,
  fetchCahier,
  supprimerCahier,
  supprimerDocument,
  type Cahier,
} from "@/lib/api/cahier";
import { lirePdfCours, lirePhotoCours, TEXTE_COURS_MAX } from "@/lib/api/cours";
import { jourLong, maintenant } from "@/lib/classe/appel";
import { ajouterJours, jourDeCours, semaineDe } from "@/lib/classe/cahier";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const carte = "rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";
const zone = `${champ} [field-sizing:content] max-h-96`;
const principal =
  "min-h-11 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60";
const secondaire =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";
const etiquette = "mb-1 block text-sm font-medium text-slate-700";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** Cahier de texte d'une classe : le professeur écrit pour sa matière, la direction lit. */
export function CahierPanel({ classeId }: { classeId: string }) {
  const t = useT();
  const [cahier, setCahier] = useState<Cahier | null>(null);
  const [jour, setJour] = useState(() => jourDeCours(maintenant().jour));
  const [matiere, setMatiere] = useState<string | null>(null);
  // Saisie non enregistrée : on prévient avant de changer de jour.
  const commence = useRef(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [cours, setCours] = useState<{ id: string; preparer: boolean } | null>(null);
  const demande = useRef(0);

  const charger = useCallback(async () => {
    const numero = ++demande.current;
    try {
      const lu = await fetchCahier(classeId);
      if (numero !== demande.current) return;
      setErreur(null);
      setCahier(lu);
      setMatiere((m) => m ?? lu.matieres[0]?.matiere_id ?? null);
    } catch (cause) {
      if (numero === demande.current) setErreur(message(t, cause));
    }
  }, [classeId, t]);

  useEffect(() => {
    void charger();
    const compteur = demande;
    return () => {
      compteur.current++;
    };
  }, [charger]);

  /** Vrai si l'action a réussi : sinon la saisie reste à l'écran. */
  async function agir(action: () => Promise<unknown>, texte: string): Promise<boolean> {
    setEnvoi(true);
    setErreur(null);
    setStatut(null);
    try {
      await action();
      commence.current = false;
      setStatut(texte);
      await charger();
      return true;
    } catch (cause) {
      setErreur(message(t, cause));
      return false;
    } finally {
      setEnvoi(false);
    }
  }

  const retour = (
    <>
      <p className="text-sm font-medium text-emerald-800 empty:hidden" role="status">
        {statut}
      </p>
      {erreur ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {t(erreur)}</p>
      ) : null}
    </>
  );

  if (!cahier) {
    return (
      <section className={`${carte} space-y-3`}>
        {retour}
        {erreur ? (
          <button className={secondaire} onClick={() => void charger()} type="button">
            {t("Réessayer")}
          </button>
        ) : (
          <p className="text-sm text-slate-700" role="status">
            {t("Chargement du cahier de texte…")}
          </p>
        )}
      </section>
    );
  }

  if (cours) {
    return (
      <CoursClassePanel
        documentId={cours.id}
        onFermer={() => {
          setCours(null);
          setStatut(null);
          void charger();
        }}
        preparer={cours.preparer}
      />
    );
  }

  /** Ouvre un cours, après avoir prévenu si une séance n'est pas enregistrée. */
  const ouvrirCours = (id: string, preparer: boolean) => choisir(() => setCours({ id, preparer }));

  function choisir(action: () => void) {
    if (commence.current && !window.confirm(t("Changer sans enregistrer ce que vous avez écrit ?"))) return;
    commence.current = false;
    setStatut(null);
    action();
  }

  const duJour = cahier.seances.filter((s) => s.jour === jour);
  const ouverte = duJour.find((s) => s.matiere_id === matiere) ?? null;
  // La mienne est déjà dans le formulaire.
  const autres = duJour.filter((s) => s !== ouverte);

  return (
    <div className="space-y-6">
      <section className={`${carte} space-y-5`}>
        <Semaine cahier={cahier} jour={jour} onJour={(j) => choisir(() => setJour(j))} />
        {cahier.matieres.length > 1 ? (
          <fieldset>
            <legend className="sr-only">{t("Matière")}</legend>
            <div className="flex flex-wrap gap-2">
              {cahier.matieres.map((m) => (
                <label
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-900 has-[:checked]:border-slate-950 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
                  key={m.matiere_id}
                >
                  <input
                    checked={matiere === m.matiere_id}
                    className="sr-only"
                    name={`matiere-${classeId}`}
                    onChange={() => choisir(() => setMatiere(m.matiere_id))}
                    type="radio"
                  />
                  <PastilleMatiere nom={m.nom} petite />
                  {t(m.nom)}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {retour}
        {matiere ? (
          <FormulaireSeance
            envoi={envoi}
            jour={jour}
            // Remonté seulement quand on change de séance : une erreur ne vide rien.
            key={`${matiere}-${jour}-${ouverte?.id ?? ""}`}
            matiere={matiere}
            onCommencer={() => (commence.current = true)}
            onEnregistrer={(saisie) =>
              void agir(
                () => enregistrerCahier(classeId, saisie),
                saisie.travail ? t("Enregistré : les élèves voient le travail à faire.") : t("Enregistré."),
              )
            }
            onRetirer={() => {
              if (ouverte && window.confirm(t("Retirer cette séance et son travail à faire ?"))) {
                void agir(() => supprimerCahier(ouverte.id), t("Séance retirée."));
              }
            }}
            seance={ouverte}
          />
        ) : null}
        {autres.length ? (
          <div>
            {matiere ? <h3 className="font-titre text-xl font-bold">{t("Ce jour-là, dans les autres matières")}</h3> : null}
            <ul className="mt-2 grid gap-3 sm:grid-cols-2">
              {autres.map((s) => (
                <li className={`flex gap-3 rounded-xl border-l-4 p-3 text-sm ${styleMatiere(s.matiere).doux}`} key={s.id}>
                  <PastilleMatiere nom={s.matiere} />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{t(s.matiere)}</p>
                    {s.contenu ? <p className="whitespace-pre-line break-words text-slate-800">{s.contenu}</p> : null}
                    {s.travail && s.a_rendre_le ? (
                      <p className="mt-1 whitespace-pre-line break-words text-slate-900">
                        <Home aria-hidden="true" className="mr-1 inline h-4 w-4 align-text-bottom" />
                        <span className="font-semibold">{t("Pour {0} :", jourLong(s.a_rendre_le, t))}</span> {s.travail}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : matiere ? null : (
          <p className="text-sm text-slate-700">{t("Rien d’écrit pour {0}.", jourLong(jour, t))}</p>
        )}
      </section>

      <section className={`${carte} space-y-4`}>
        <h2 className="text-2xl font-bold">{t("Documents de la classe")}</h2>
        {cahier.documents.length ? (
          <ul className="divide-y divide-slate-100">
            {cahier.documents.map((d) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm" key={d.id}>
                <PastilleMatiere nom={d.matiere} />
                <div className="min-w-0 flex-1 basis-40">
                  {d.url ? (
                    <ApercuLien matiere={d.matiere} titre={t("{0} : {1}", t(d.matiere), d.titre)} url={d.url} />
                  ) : (
                    <>
                      <p className="font-semibold text-slate-900">
                        {t("{0} : {1}", t(d.matiere), d.titre)}</p>
                      <EtatCours cours={d.cours ?? null} />
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {d.contenu && (d.modifiable || d.cours) ? (
                    <button
                      aria-label={t("{0} : {1}", d.cours ? (d.cours.publie_le || !d.modifiable ? t("Voir") : t("Relire et envoyer")) : t("Préparer avec Eureka"), d.titre)}
                      className={d.cours?.publie_le || !d.modifiable ? boutonNeutre : d.cours ? boutonPrincipal : boutonAction}
                      disabled={envoi}
                      onClick={() => ouvrirCours(d.id, !d.cours)}
                      type="button"
                    >
                      {d.cours ? (
                        d.cours.publie_le || !d.modifiable ? t("Voir") : t("Relire et envoyer")
                      ) : (
                        <>
                          <Sparkles aria-hidden="true" className="h-4 w-4" />
                          {t("Préparer avec Eureka")}
                        </>
                      )}
                    </button>
                  ) : null}
                  {d.modifiable ? (
                    <button
                      aria-label={t("Retirer le document {0}", d.titre)}
                      className={`${secondaire} text-rose-800`}
                      disabled={envoi}
                      onClick={() => {
                        if (window.confirm(t("Retirer « {0} » ?", d.titre))) {
                          void agir(() => supprimerDocument(d.id), t("Document retiré."));
                        }
                      }}
                      type="button"
                    >
                      {t("Retirer")}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-700">{t("Aucun document partagé.")}</p>
        )}
        {cahier.matieres.length ? (
          <FormulaireDocument classeId={classeId}
            envoi={envoi}
            matieres={cahier.matieres}
            onAjouter={(d, preparer) => {
              let id = "";
              return agir(async () => {
                id = (await ajouterDocument(classeId, d)).id;
              }, t("Document partagé avec la classe.")).then((reussi) => {
                if (reussi && preparer) setCours({ id, preparer: true });
                return reussi;
              });
            }}
          />
        ) : null}
      </section>
    </div>
  );
}

function ChampMatiere({
  id,
  matieres,
}: {
  id: string;
  matieres: Cahier["matieres"];
}) {
  const t = useT();
  return (
    <div>
      <label className={etiquette} htmlFor={id}>
        {t("Matière")}
      </label>
      <select className={champ} id={id} name="matiere">
        {matieres.map((m) => (
          <option key={m.matiere_id} value={m.matiere_id}>
            {t(m.nom)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Une case par jour de cours, avec les matières déjà remplies. */
function Semaine({ cahier, jour, onJour }: { cahier: Cahier; jour: string; onJour: (jour: string) => void }) {
  const t = useT();
  const jours = semaineDe(jour);
  const aujourdhui = maintenant().jour;
  const fleche = "grid h-11 w-11 place-items-center rounded-xl border border-slate-300 text-slate-900 hover:bg-slate-50";
  const court = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(t.locale, options);
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <button aria-label={t("Semaine précédente")} className={fleche} onClick={() => onJour(ajouterJours(jour, -7))} type="button">
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h2 className="text-center text-2xl font-bold">
          <CalendarDays aria-hidden="true" className="mr-2 inline h-5 w-5 align-text-bottom text-indigo-600" />
          {t("Du {0} au {1}", court(jours[0], { day: "numeric", month: "short" }), court(jours[5], { day: "numeric", month: "short" }))}
        </h2>
        <button aria-label={t("Semaine suivante")} className={fleche} onClick={() => onJour(ajouterJours(jour, 7))} type="button">
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {jours.map((j) => {
          const seances = cahier.seances.filter((s) => s.jour === j);
          const travaux = seances.filter((s) => s.travail).length;
          return (
            <button
              aria-label={`${jourLong(j, t)}${j === aujourdhui ? t(", aujourd’hui") : ""} : ${
                seances.length ? seances.map((s) => t(s.matiere)).join(", ") : t("rien d’écrit")
              }${travaux ? t(", avec du travail à faire") : ""}`}
              aria-pressed={j === jour}
              className="flex min-h-28 flex-col items-center gap-1 rounded-2xl border-2 border-slate-200 bg-white p-2 text-slate-900 hover:border-slate-400 aria-pressed:border-slate-950 aria-pressed:bg-slate-100"
              key={j}
              onClick={() => onJour(j)}
              type="button"
            >
              <span className="text-xs font-semibold capitalize">{court(j, { weekday: "short" })}</span>
              <span
                className={`grid h-8 w-8 place-items-center rounded-full text-base font-semibold ${j === aujourdhui ? "bg-indigo-700 text-white" : ""}`}
              >
                {Number(j.slice(8))}
              </span>
              <span className="flex flex-wrap justify-center gap-1">
                {seances.slice(0, 3).map((s) => (
                  <PastilleMatiere key={s.id} nom={s.matiere} petite />
                ))}
                {seances.length > 3 ? <span className="text-xs font-semibold leading-6">+{seances.length - 3}</span> : null}
              </span>
              {travaux ? <Home aria-hidden="true" className="h-4 w-4 text-slate-700" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const RACCOURCIS = [
  ["Demain", 1],
  ["Dans 2 jours", 2],
  ["Dans 1 semaine", 7],
] as const;

function FormulaireSeance({
  matiere,
  jour,
  seance,
  envoi,
  onCommencer,
  onEnregistrer,
  onRetirer,
}: {
  matiere: string;
  jour: string;
  seance: Cahier["seances"][number] | null;
  envoi: boolean;
  onCommencer: () => void;
  onEnregistrer: (saisie: Parameters<typeof enregistrerCahier>[1]) => void;
  onRetirer: () => void;
}) {
  const t = useT();
  const id = useId();
  const [contenu, setContenu] = useState(seance?.contenu ?? "");
  const [travail, setTravail] = useState(seance?.travail ?? "");
  const [pour, setPour] = useState(seance?.a_rendre_le ?? "");
  const aFaire = travail.trim();
  const bloc = "rounded-2xl border border-slate-200 p-4";
  const titre = "mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900";

  function soumettre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onEnregistrer({
      matiere_id: matiere,
      jour,
      contenu: contenu.trim() || null,
      travail: aFaire || null,
      a_rendre_le: aFaire ? pour : null,
    });
  }

  return (
    <form className="space-y-4" onChange={onCommencer} onSubmit={soumettre}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={bloc}>
          <label className={titre} htmlFor={`${id}-contenu`}>
            <BookOpen aria-hidden="true" className="h-5 w-5 text-indigo-600" />
            {t("Fait en classe")}
          </label>
          <textarea
            className={`${zone} min-h-28`}
            id={`${id}-contenu`}
            maxLength={4000}
            onChange={(event) => setContenu(event.target.value)}
            value={contenu}
          />
        </div>
        <div className={bloc}>
          <label className={titre} htmlFor={`${id}-travail`}>
            <Home aria-hidden="true" className="h-5 w-5 text-indigo-600" />
            {t("À faire à la maison")}
          </label>
          <textarea
            className={`${zone} min-h-28`}
            id={`${id}-travail`}
            maxLength={1000}
            onChange={(event) => setTravail(event.target.value)}
            value={travail}
          />
          {aFaire ? (
            <fieldset className="mt-3">
              <legend className={etiquette}>{t("Pour quand ?")}</legend>
              <div className="flex flex-wrap items-center gap-2">
                {RACCOURCIS.map(([texte, n]) => {
                  const date = jourDeCours(ajouterJours(jour, n));
                  return (
                    <button
                      aria-pressed={pour === date}
                      className={`${secondaire} aria-pressed:border-slate-950 aria-pressed:bg-indigo-900 aria-pressed:text-white`}
                      key={texte}
                      onClick={() => {
                        onCommencer();
                        setPour(date);
                      }}
                      type="button"
                    >
                      {/* Le jour écrit seul si le cours n'est pas aujourd'hui. */}
                      {jour === maintenant().jour ? t(texte) : new Date(`${date}T12:00:00`).toLocaleDateString(t.locale, { weekday: "short", day: "numeric" })}
                    </button>
                  );
                })}
                <input
                  aria-label={t("Autre date")}
                  className="min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
                  min={jour}
                  onChange={(event) => setPour(event.target.value)}
                  required
                  type="date"
                  value={pour}
                />
              </div>
            </fieldset>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={principal} disabled={envoi || (!contenu.trim() && !aFaire)} type="submit">
          {seance ? t("Enregistrer les changements") : t("Enregistrer la séance")}
        </button>
        {seance ? (
          <button className={`${secondaire} text-rose-800`} disabled={envoi} onClick={onRetirer} type="button">
            {t("Retirer la séance")}
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** Où en est le cours, en un coup d'œil. */
function EtatCours({ cours }: { cours: Cahier["documents"][number]["cours"] | null }) {
  const t = useT();
  if (!cours) return <p className="text-slate-700">{t("Texte de cours")}</p>;
  if (!cours.publie_le) {
    return <p className="mt-1 inline-block rounded-full bg-sable px-3 py-0.5 font-semibold text-slate-900">{t("À relire")}</p>;
  }
  return (
    <p className="mt-1 flex items-center gap-1.5 font-semibold text-emerald-800">
      <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
      {cours.nb_eleves === 0
        ? t("Envoyé")
        : t("Envoyé, ajouté par {0} élève{1}", cours.nb_eleves, cours.nb_eleves > 1 ? "s" : "")}
    </p>
  );
}

function FormulaireDocument({
  classeId,
  matieres,
  envoi,
  onAjouter,
}: {
  classeId: string;
  matieres: Cahier["matieres"];
  envoi: boolean;
  onAjouter: (document: Parameters<typeof ajouterDocument>[1], preparer: boolean) => Promise<boolean>;
}) {
  const t = useT();
  const id = useId();
  const [type, setType] = useState<"photo" | "texte" | "lien">("photo");
  const [lecture, setLecture] = useState<{ etat: "encours" | "lu" | "erreur"; texte: string } | null>(null);
  const zoneTexte = useRef<HTMLTextAreaElement>(null);
  const champTitre = useRef<HTMLInputElement>(null);
  const formulaire = useRef<HTMLFormElement>(null);
  // La matière choisie dit à l'API quel professeur a le droit de lire.
  const photos = usePhotosCours(async (photo) => {
    const page = await lirePhotoCours(classeId, String(new FormData(formulaire.current!).get("matiere")), photo);
    const titre = champTitre.current;
    if (titre && !titre.value.trim()) titre.value = page.titre.slice(0, 150);
    return page;
  });
  const textePhotos = texteDesPages(photos.pages);
  const tropLong = type === "photo" && textePhotos.length > TEXTE_COURS_MAX;

  async function remplir(fichier: File) {
    setLecture({ etat: "encours", texte: t("Lecture du PDF…") });
    try {
      const { texte, coupe } = await lirePdfCours(fichier);
      if (zoneTexte.current) zoneTexte.current.value = texte;
      if (champTitre.current && !champTitre.current.value.trim()) {
        champTitre.current.value = fichier.name.replace(/\.pdf$/i, "").slice(0, 150);
      }
      setLecture({
        etat: "lu",
        texte: coupe
          ? t("PDF trop long : seuls les {0} premiers caractères sont là. Partagez la suite dans un second document.", TEXTE_COURS_MAX.toLocaleString(t.locale))
          : t("Texte rempli. Vérifiez-le avant de partager."),
      });
    } catch (cause) {
      setLecture({ etat: "erreur", texte: message(t, cause) });
    }
  }

  async function soumettre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const envoye = event.currentTarget;
    const f = new FormData(envoye);
    const reussi = await onAjouter(
      {
        matiere_id: String(f.get("matiere")),
        titre: String(f.get("titre")).trim(),
        url: type === "lien" ? String(f.get("url")).trim() : null,
        contenu: type === "photo" ? textePhotos : type === "texte" ? String(f.get("contenu")).trim() : null,
      },
      type !== "lien" && f.get("preparer") === "on",
    );
    if (reussi) {
      envoye.reset();
      photos.vider();
      setLecture(null);
    }
  }

  return (
    <details className="rounded-xl border border-slate-200 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">{t("Partager un document")}</summary>
      <form className="mt-3 grid gap-4 sm:grid-cols-2" onSubmit={(event) => void soumettre(event)} ref={formulaire}>
        <ChampMatiere id={`${id}-matiere`} matieres={matieres} />
        <div>
          <label className={etiquette} htmlFor={`${id}-titre`}>
            {t("Titre")}
          </label>
          <input className={champ} id={`${id}-titre`} maxLength={150} name="titre" ref={champTitre} required />
        </div>
        <fieldset className="sm:col-span-2">
          <legend className={etiquette}>{t("Type de document")}</legend>
          <div className="flex flex-wrap gap-x-6">
            {(
              [
                ["photo", t("Des photos du cours")],
                ["texte", t("Un texte de cours")],
                ["lien", t("Un lien")],
              ] as const
            ).map(([valeur, label]) => (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-900" key={valeur}>
                <input
                  checked={type === valeur}
                  className="h-5 w-5 accent-indigo-700"
                  name={`${id}-type`}
                  onChange={() => setType(valeur)}
                  type="radio"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="sm:col-span-2">
          {type === "photo" ? null : (
            <label className={etiquette} htmlFor={`${id}-${type}`}>
              {type === "lien" ? t("Adresse (https://…)") : t("Texte, que l’élève pourra ajouter à son carnet")}
            </label>
          )}
          {type === "photo" ? (
            <div className="rounded-2xl bg-indigo-50 p-4">
              <PhotosCours {...photos} quota={t("Chaque photo compte pour une de vos 20 demandes du jour à Eureka.")} />
              {tropLong ? (
                <p className="mt-3 rounded-xl bg-sable p-3 text-sm font-medium" role="status">
                  {t("Ce cours est trop long. Retirez une page et partagez-la dans un second document.")}
                </p>
              ) : null}
            </div>
          ) : type === "lien" ? (
            <input
              autoCapitalize="none"
              className={champ}
              id={`${id}-lien`}
              maxLength={2000}
              name="url"
              pattern="https?://.+"
              required
              spellCheck={false}
              title={t("Une adresse qui commence par https://")}
              type="url"
            />
          ) : (
            <>
              <textarea
                className={`${zone} min-h-32`}
                id={`${id}-texte`}
                maxLength={TEXTE_COURS_MAX}
                name="contenu"
                ref={zoneTexte}
                required
              />
              <label
                className={`mt-2 cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-600 ${boutonAction}`}
              >
                <FileUp aria-hidden="true" className="h-4 w-4" />
                {t("Remplir depuis un PDF")}
                <input
                  accept="application/pdf"
                  className="sr-only"
                  disabled={lecture?.etat === "encours"}
                  onChange={(event) => {
                    const fichier = event.target.files?.[0];
                    event.target.value = "";
                    if (fichier) void remplir(fichier);
                  }}
                  type="file"
                />
              </label>
              <p
                className={`mt-2 text-sm font-medium empty:hidden ${lecture?.etat === "erreur" ? "text-red-800" : "text-slate-800"}`}
                role="status"
              >
                {lecture?.texte}
              </p>
            </>
          )}
          {type === "lien" ? null : (
              <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-indigo-50 p-3 text-slate-900">
                <input className="h-5 w-5 shrink-0 accent-indigo-700" defaultChecked name="preparer" type="checkbox" />
                <span>
                  <span className="block font-semibold">{t("Préparer un résumé, des fiches et un quiz")}</span>
                  <span className="block text-sm">{t("Eureka s’en charge, vous relisez avant l’envoi.")}</span>
                </span>
              </label>
          )}
        </div>
        <div className="sm:col-span-2">
          <button className={principal} disabled={envoi || lecture?.etat === "encours" || (type === "photo" && (tropLong || !photosPretes(photos.pages)))} type="submit">
            {t("Partager avec la classe")}
          </button>
        </div>
      </form>
    </details>
  );
}
