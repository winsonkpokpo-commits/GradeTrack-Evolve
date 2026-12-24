"use client";

import { Fragment, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";

import type { ContenuBulletin, Groupe, LigneBulletin } from "@/lib/api/bulletins";
import { DECISIONS, DISTINCTIONS, GROUPES, moyenneEnLettres, nomBulletin, SANCTIONS } from "@/lib/classe/bulletin";
import { afficherMoyenne, afficherRang } from "@/lib/classe/moyennes";
import { useT } from "@/lib/langue/contexte";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const dateCourte = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-1.5">
      <dt className="shrink-0 text-slate-700">{label} :</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

function LigneMatiere({ ligne: m }: { ligne: LigneBulletin }) {
  return (
  <tr>
    <th scope="row">
      {m.nom}
      {m.professeur ? <span className="block text-[0.85em] font-normal">{m.professeur}</span> : null}
    </th>
    <td>{afficherMoyenne(m.interrogations)}</td>
    <td className="whitespace-nowrap">{m.devoirs.length ? m.devoirs.map((n) => afficherMoyenne(n)).join(" · ") : "—"}</td>
    <td>{afficherMoyenne(m.composition)}</td>
    <td className="font-semibold">{m.etat === "dispense" ? "Disp." : afficherMoyenne(m.moyenne)}</td>
    <td>{nombre.format(m.coefficient)}</td>
    <td>{afficherMoyenne(m.moyenne === null ? null : m.moyenne * m.coefficient)}</td>
    <td>{afficherRang(m.rang, m.ex_aequo)}</td>
    <td className="whitespace-nowrap">
      {m.min === null ? "—" : `${afficherMoyenne(m.min)} – ${afficherMoyenne(m.max)}`}
    </td>
    <td className="texte">{m.appreciation ?? ""}</td>
  </tr>
  );
}

export type BulletinIllustre = { contenu: ContenuBulletin; logo?: string | null; photo?: string | null };

/** Bulletin d'un élève, au format A4 à l'impression. */
export function Bulletin({ contenu: c, logo, photo }: BulletinIllustre) {
  const nom = nomBulletin(c);
  const lieu = [c.ecole.ville, c.ecole.commune, c.ecole.departement].filter(
    (valeur, i, tous) => valeur && tous.indexOf(valeur) === i,
  );
  // Un bulletin clôturé avant les groupes garde sa présentation d'origine.
  const ordre = c.groupes?.length ? (Object.keys(GROUPES) as Groupe[]) : [null];
  const parGroupe = ordre.map((groupe) => ({
    groupe,
    matieres: c.matieres.filter((m) => groupe === null || (m.groupe ?? "autres") === groupe),
  }));
  const provisoire = c.etat !== "complete";
  return (
    <article aria-label={`Bulletin de ${nom}`} className="bulletin space-y-3 border-b border-slate-300 p-4 sm:p-6 print:p-0">
      <header className="flex flex-wrap justify-between gap-x-6 gap-y-1">
        <div className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- petite image déjà réduite, imprimée telle quelle */}
          {logo ? <img alt="" className="h-16 w-16 shrink-0 object-contain" height={64} src={logo} width={64} /> : null}
          <div className="min-w-0">
            <p className="text-base font-bold">{c.ecole.nom}</p>
            {lieu.length ? <p>{lieu.join(" · ")}</p> : null}
            {c.ecole.entete ? <p className="whitespace-pre-line">{c.ecole.entete}</p> : null}
          </div>
        </div>
        {c.annee ? <p>Année scolaire {c.annee}</p> : null}
      </header>
      <h3 className="border-y border-slate-500 py-1 text-center text-base font-bold uppercase">
        Bulletin de notes · {c.periode.nom}
        {provisoire ? " (provisoire)" : ""}
      </h3>
      <div className="flex items-start gap-4">
      <dl className="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 sm:grid-cols-2 print:grid-cols-2">
        <Info label="Élève">{nom}</Info>
        {c.eleve.matricule ? <Info label="Matricule">{c.eleve.matricule}</Info> : null}
        <Info label="Classe">{c.classe.nom}</Info>
        {c.eleve.date_naissance ? <Info label="Né(e) le">{dateCourte(c.eleve.date_naissance)}</Info> : null}
        <Info label="Effectif">{c.classe.effectif}</Info>
        {c.classe.professeur_principal ? (
          <Info label="Professeur principal">{c.classe.professeur_principal}</Info>
        ) : null}
        {c.heures_absence !== null ? <Info label="Heures d’absence">{c.heures_absence}</Info> : null}
      </dl>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- petite image déjà réduite, imprimée telle quelle
          <img alt={`Photo de ${nom}`} className="h-20 w-16 shrink-0 border border-slate-400 object-cover" height={80} src={photo} width={64} />
        ) : null}
      </div>

      <div
        aria-label={`Notes de ${nom}`}
        className="bulletin-tableau focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        role="region"
        tabIndex={0}
      >
        <table className="tabular-nums">
          <thead>
            <tr>
              <th className="texte" scope="col">Matière</th>
              <th scope="col">Interro.</th>
              <th scope="col">Devoirs</th>
              <th scope="col">Compo.</th>
              <th scope="col">Moy. /20</th>
              <th scope="col">Coef.</th>
              <th scope="col">Moy. × coef.</th>
              <th scope="col">Rang</th>
              <th scope="col">Min – max</th>
              <th className="texte" scope="col">Appréciation</th>
            </tr>
          </thead>
          <tbody>
            {parGroupe.map(({ groupe, matieres }) => {
              const bilan = c.groupes?.find((g) => g.groupe === groupe);
              return (
                <Fragment key={groupe ?? "tout"}>
                  {matieres.map((m) => (
                    <LigneMatiere key={m.matiere_id} ligne={m} />
                  ))}
                  {groupe && bilan ? (
                    <tr className="groupe">
                      <th colSpan={4} scope="row">{GROUPES[groupe]}</th>
                      <td>{afficherMoyenne(bilan.moyenne)}</td>
                      <td>{nombre.format(bilan.coefficients)}</td>
                      <td>{afficherMoyenne(bilan.moyenne * bilan.coefficients)}</td>
                      <td colSpan={3} />
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <th className="texte" colSpan={5} scope="row">Total</th>
              <td>{c.coefficients === null ? "—" : nombre.format(c.coefficients)}</td>
              <td>{afficherMoyenne(c.points)}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
        <section className="border border-slate-500 p-2">
          <p className="text-base font-bold">
            Moyenne : {afficherMoyenne(c.moyenne)}
            {c.moyenne !== null ? "/20" : ""}
          </p>
          {c.moyenne !== null ? <p className="italic">{moyenneEnLettres(c.moyenne)}</p> : null}
          <dl className="mt-1 space-y-0.5">
            <Info label="Rang">
              {afficherRang(c.rang, c.ex_aequo)}
              {c.rang !== null ? ` sur ${c.classe.classes}` : ""}
            </Info>
            <Info label="Classe">
              moyenne {afficherMoyenne(c.classe.moyenne)}, de {afficherMoyenne(c.classe.min)} à{" "}
              {afficherMoyenne(c.classe.max)}
            </Info>
            {c.bilans.length > 1
              ? c.bilans.map((b) => (
                  <Info key={b.rang_periode} label={b.nom}>
                    {afficherMoyenne(b.moyenne)} ({afficherRang(b.rang, b.ex_aequo)})
                  </Info>
                ))
              : null}
            {c.annuelle ? (
              <Info label="Moyenne annuelle">
                {afficherMoyenne(c.annuelle.moyenne)} ({afficherRang(c.annuelle.rang, c.annuelle.ex_aequo)})
              </Info>
            ) : null}
          </dl>
        </section>
        <section className="border border-slate-500 p-2">
          <p className="font-bold">Conseil de classe</p>
          {c.distinction ? <p className="font-semibold">{DISTINCTIONS[c.distinction]}</p> : null}
          {c.sanction ? <p className="font-semibold">{SANCTIONS[c.sanction]}</p> : null}
          {c.appreciation ? <p className="whitespace-pre-line">{c.appreciation}</p> : null}
          {c.decision ? (
            <p className="mt-1">
              Décision : <strong>{DECISIONS[c.decision]}</strong>
            </p>
          ) : null}
        </section>
      </div>
      <div className="grid grid-cols-3 gap-3 pb-10 text-center">
        <p>Le professeur principal</p>
        <p>Le parent</p>
        <p>Le chef d’établissement</p>
      </div>
    </article>
  );
}

/** Aperçu à l'écran ; seuls les bulletins sortent à l'impression (ou en PDF). */
export function DialogueBulletins({ bulletins, onFermer }: { bulletins: BulletinIllustre[]; onFermer: () => void }) {
  const t = useT();
  const dialogue = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialogue.current;
    if (element && !element.open) element.showModal();
  }, []);
  return createPortal(
    <dialog
      aria-labelledby="dialogue-bulletins-titre"
      className="imprimable modern-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(56rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      onClose={onFermer}
      ref={dialogue}
    >
      <div className="affiche-actions sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white p-4">
        <div>
          <h2 className="text-base font-semibold" id="dialogue-bulletins-titre">
            {bulletins.length > 1 ? t("{0} bulletins", bulletins.length) : t("Bulletin")}
          </h2>
          <p className="text-sm text-slate-600">{t("Pour un fichier PDF, choisissez « Enregistrer au format PDF ».")}</p>
        </div>
        <div className="flex gap-2">
          <button
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            onClick={() => window.print()}
            type="button"
          >
            <Printer aria-hidden="true" className="h-4 w-4" />
            {t("Imprimer")}
          </button>
          <button
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50"
            onClick={() => dialogue.current?.close()}
            type="button"
          >
            {t("Fermer")}
          </button>
        </div>
      </div>
      {/* Une page nommée (« page: ») est ignorée dans un dialogue : format posé tant qu'il est ouvert. */}
      <style media="print">{"@page { size: A4 portrait; margin: 8mm; }"}</style>
      {bulletins.map((bulletin, i) => (
        <Bulletin key={i} {...bulletin} />
      ))}
    </dialog>,
    document.body,
  );
}
