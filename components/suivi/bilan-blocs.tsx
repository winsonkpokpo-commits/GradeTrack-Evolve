"use client";

import {
  Activity, Award, CalendarCheck, CalendarX, ClipboardX, FileCheck, Gauge, House, MessagesSquare, NotebookPen, Palette, PartyPopper,
  RotateCcw, School, Send, Target, ThumbsUp, Timer, TrendingDown, TrendingUp, TriangleAlert, UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import type { ActionBilan, Bilan, PointBilan } from "@/lib/api/bilan";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";
import type { Traducteur } from "@/lib/langue/traduire";

const format = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }));
const s = (n: number | null) => ((n ?? 0) > 1 ? "s" : "");

/** L'essentiel en quelques mots. */
export function verdictBilan(t: Traducteur, bilan: Bilan): string {
  const prenom = bilan.prenom || t("L’élève");
  return {
    progres: t("{0} progresse", prenom),
    stable: t("{0} tient son niveau", prenom),
    partage: t("Des progrès, et des points à surveiller"),
    attention: t("{0} a besoin d’un coup de main", prenom),
    depart: t("Le bilan se remplira dès les premières notes"),
  }[bilan.verdict];
}

function Pictogramme({ icone: Icone }: { icone: LucideIcon }) {
  return (
    <span aria-hidden="true" className="inline-grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-900 text-white">
      <Icone className="h-5 w-5" />
    </span>
  );
}

function Ligne({ image, titre, detail, valeur }: { image: ReactNode; titre: string; detail: string; valeur?: ReactNode }) {
  return (
    <li className="flex items-start gap-3 rounded-2xl bg-white p-3 sm:p-4 print:break-inside-avoid print:p-2">
      <span className="contents print:hidden">{image}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 break-words font-semibold text-slate-900">{titre}</p>
          {valeur}
        </div>
        <p className="text-sm text-slate-700">{detail}</p>
      </div>
    </li>
  );
}

function Point({ point: p }: { point: PointBilan }) {
  const t = useT();
  const n = (valeur: number | null) => format(t).format(valeur ?? 0);
  if (p.matiere === null) {
    if (p.genre === "assidu") {
      return (
        <Ligne
          detail={t("Aucune absence en cours depuis 30 jours.")}
          image={<Pictogramme icone={CalendarCheck} />}
          titre={t("Toujours présent en classe")}
        />
      );
    }
    if (p.genre === "absences") {
      return (
        <Ligne
          detail={
            p.non_justifiees
              ? t("En 30 jours, dont {0} non justifié{1}.", p.non_justifiees, s(p.non_justifiees))
              : t("En 30 jours, tous justifiés.")
          }
          image={<Pictogramme icone={CalendarX} />}
          titre={t("{0} cours manqué{1}", p.nombre ?? 0, s(p.nombre))}
        />
      );
    }
    return (
      <Ligne
        detail={t("En 2 mois. Chacune compte 0 dans la moyenne.")}
        image={<Pictogramme icone={ClipboardX} />}
        titre={t("{0} évaluation{1} manquée{1}", p.nombre ?? 0, s(p.nombre))}
      />
    );
  }
  const evolue = p.genre === "progres" || p.genre === "baisse";
  const Icone = { progres: TrendingUp, baisse: TrendingDown, point_fort: Award, faible: Gauge }[
    p.genre as "progres" | "baisse" | "point_fort" | "faible"
  ];
  return (
    <Ligne
      detail={
        evolue
          ? t("Ses deux dernières notes, contre {0} avant.", n(p.avant))
          : p.genre === "point_fort"
            ? t("Son point fort en ce moment.")
            : t("Sous la moyenne.")
      }
      image={<PastilleMatiere nom={p.matiere} />}
      titre={t(p.matiere)}
      valeur={
        <p className="flex shrink-0 items-center gap-1.5 font-titre text-2xl font-bold tabular-nums">
          <Icone aria-hidden="true" className="h-5 w-5" />
          <span className="sr-only">{evolue ? (p.genre === "progres" ? t("En hausse") : t("En baisse")) : t("Moyenne")} </span>
          {n(evolue ? p.apres : p.moyenne)}
          <span className="sr-only text-sm sm:not-sr-only">/20</span>
        </p>
      }
    />
  );
}

function texteAction(t: Traducteur, a: ActionBilan, prenom: string, ecole: boolean): [LucideIcon, string, string] {
  const matiere = t(a.matiere ?? "");
  const nombre = a.nombre ?? 0;
  switch (a.genre) {
    case "justifier":
      return [FileCheck, t("Justifiez {0} absence{1}", nombre, s(nombre)), t("Auprès de la vie scolaire de l’école.")];
    case "reprendre":
      return [RotateCcw, t("{0} : reprenez ensemble le dernier devoir", matiere), t("Question par question, en cherchant d’où vient chaque erreur.")];
    case "seances":
      return [Timer, t("{0} : trois petites séances par semaine", matiere), t("Vingt minutes suffisent : relire la leçon, puis refaire un exercice corrigé en classe.")];
    case "rattraper":
      return [
        ClipboardX,
        ecole ? t("Organisez le rattrapage de l’évaluation manquée") : t("Demandez à rattraper l’évaluation manquée"),
        t("Sans rattrapage, le 0 reste dans la moyenne."),
      ];
    case "travaux":
      return [NotebookPen, t("Regardez ensemble le cahier de texte"), t("Travaux dépassés et pas encore cochés : {0}.", nombre)];
    case "envoyes":
      return [Send, t("Rappelez les exercices envoyés par ses professeurs"), t("En attente dans son espace : {0}.", nombre)];
    case "viser":
      return [Target, t("{0} : visez {1} de moyenne", matiere, format(t).format(a.cible ?? 0)), t("C’est là qu’il reste le plus de points à gagner.")];
    case "feliciter":
      return [PartyPopper, t("Félicitez {0}", prenom), a.matiere ? t("Pour ses résultats en {0}.", matiere) : t("Pour sa bonne conduite en classe.")];
    case "carnet":
      return [NotebookPen, t("Ajoutez un premier cours dans un carnet"), t("Eureka en fait un résumé, des fiches et un quiz.")];
    case "famille":
      return [UsersRound, t("Rencontrez la famille"), t("Plusieurs signaux en même temps : mieux vaut en parler vite.")];
    case "professeur":
      return [MessagesSquare, t("{0} : faites le point avec le professeur", matiere), t("La baisse est récente, elle se rattrape plus facilement maintenant.")];
    case "soutien":
      return [Timer, t("{0} : proposez du soutien", matiere), t("Le professeur peut préparer une séance de rattrapage à partir d’un quiz.")];
    case "bouger":
      return [Activity, t("{0} : bougez un peu chaque semaine", matiere), t("Marche, course ou jeu de ballon, deux fois par semaine. En cas de souci de santé, prévenez l’école.")];
    case "pratiquer":
      return [Palette, t("{0} : pratiquez un peu chaque semaine", matiere), t("Refaire à la maison ce qui a été montré en classe, même dix minutes.")];
    case "dialoguer":
      return [MessagesSquare, t("{0} : parlez-en ensemble, au calme", matiere), t("Demandez ce qui se passe en classe, puis faites le point avec l’école.")];
    case "comprendre":
      return [MessagesSquare, t("{0} : cherchez la cause avec le professeur", matiere), t("Santé, matériel, participation ou épreuve manquée : la solution n’est pas la même.")];
    case "ecouter":
      return [MessagesSquare, t("{0} : prenez un moment pour l’écouter", matiere), t("Cherchez ce qui a changé avant de décider d’une sanction.")];
    case "justificatifs":
      return [FileCheck, t("Demandez {0} justificatif{1} d’absence", nombre, s(nombre)), t("La famille voit aussi ces absences dans GradeTrack.")];
    case "rien":
      return [ThumbsUp, t("Rien de particulier à faire"), t("Le bilan suit les prochaines notes.")];
  }
}

function Bloc({
  titre, icone: Icone, fond, vide, children,
}: { titre: string; icone: LucideIcon; fond: string; vide?: string; children: ReactNode[] }) {
  return (
    <section className={`rounded-3xl p-3 sm:p-5 print:border print:border-slate-400 print:p-3 ${fond}`}>
      <h3 className="flex items-center gap-2 px-1 pt-1 font-titre text-xl font-bold">
        <Icone aria-hidden="true" className="h-5 w-5 shrink-0" />
        {titre}
      </h3>
      {children.length ? <ul className="mt-4 space-y-2 print:mt-2">{children}</ul> : <p className="mt-3 text-slate-800">{vide}</p>}
    </section>
  );
}

/** Ce qui va, ce qui demande attention, quoi faire. Trois blocs pour la famille, quatre pour l'école. */
export function BlocsBilan({ bilan }: { bilan: Bilan }) {
  const t = useT();
  const prenom = bilan.prenom || t("l’élève");
  const ecole = bilan.ecole.length > 0;
  const actions = (liste: ActionBilan[], pourEcole: boolean) =>
    liste.map((a) => {
      const [icone, titre, detail] = texteAction(t, a, prenom, pourEcole);
      return <Ligne detail={detail} image={<Pictogramme icone={icone} />} key={a.genre} titre={titre} />;
    });
  const points = (liste: PointBilan[]) => liste.map((p) => <Point key={`${p.genre}-${p.matiere}`} point={p} />);
  return (
    <div className={`grid grid-cols-1 items-start gap-4 ${ecole ? "md:grid-cols-2" : "lg:grid-cols-3"}`}>
      <Bloc fond="bg-sauge" icone={ThumbsUp} titre={t("Ce qui va bien")} vide={t("Rien de net pour l’instant : les prochaines notes le diront.")}>
        {points(bilan.va_bien)}
      </Bloc>
      <Bloc fond="bg-sable" icone={TriangleAlert} titre={t("À surveiller")} vide={t("Rien à signaler.")}>
        {points(bilan.attention)}
      </Bloc>
      {ecole ? (
        <div className="print:hidden">
          <Bloc fond="bg-terre" icone={School} titre={t("À faire à l’école")}>{actions(bilan.ecole, true)}</Bloc>
        </div>
      ) : null}
      <Bloc fond="bg-indigo-100" icone={House} titre={t("À faire à la maison")}>{actions(bilan.maison, false)}</Bloc>
    </div>
  );
}
