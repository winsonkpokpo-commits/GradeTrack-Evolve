import type { ReactNode } from "react";
import Link from "next/link";
import {
  Ban, Check, Clock, Cookie, Database, Eye, Flag, HandHeart, Mail, Minus, Server, ShieldCheck, Sparkles, UserCheck,
  type LucideIcon,
} from "lucide-react";

import { ChoixLangue } from "@/components/langue/choix-langue";
import { boutonPrincipal } from "@/components/ui/boutons";
import { Logo } from "@/components/ui/logo";
import { AGE_SANS_PARENT, CONTACT, DONNEES, DROITS, DUREES, QUI_VOIT, RESPONSABLE, SERVICES, type Acces } from "@/lib/confidentialite";
import { traducteurDe } from "@/lib/langue/serveur";
import type { Langue, Traducteur } from "@/lib/langue/traduire";

const ESSENTIEL: { icone: LucideIcon; texte: string; fond: string }[] = [
  { icone: Ban, texte: "Aucune publicité, aucune donnée vendue.", fond: "bg-sauge" },
  { icone: UserCheck, texte: "L’élève donne son accord avant qu’une école ou un parent le suive.", fond: "bg-sable" },
  { icone: Sparkles, texte: "Eureka ne reçoit ni nom, ni e-mail, ni note.", fond: "bg-terre" },
  { icone: ShieldCheck, texte: "Élèves et parents effacent leur compte eux-mêmes.", fond: "bg-indigo-50" },
];

const PUBLICS = ["Élève", "Parent", "Prof.", "Direction"];

/** Politique de confidentialité, lue avec ou sans compte. */
export function PageConfidentialite({ langue }: { langue: Langue }) {
  const t = traducteurDe(langue);
  return (
    <div className="mx-auto w-[min(64rem,100%-1.5rem)] py-4 text-indigo-900 sm:py-6">
      <header className="flex items-center justify-between gap-4">
        <Link className="rounded-xl" href="/">
          <Logo />
        </Link>
        <ChoixLangue className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 font-medium transition-colors hover:bg-indigo-50" court />
        <Link className={boutonPrincipal} href="/login">
          {t("Mon espace")}
        </Link>
      </header>
      <main className="mt-8 space-y-4">
        <div className="pb-4 sm:pt-6">
          <h1 className="text-4xl font-bold leading-[1.08] sm:text-6xl">{t("Vos données vous appartiennent")}</h1>
          <p className="mt-4 max-w-prose text-pretty text-lg">
            {t("Voici ce que GradeTrack garde, pourquoi, et qui peut le voir.")}
          </p>
          <p className="mt-2 text-sm text-slate-700">{t("Politique de confidentialité, mise à jour le 26 décembre 2026")}</p>
        </div>

        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ESSENTIEL.map(({ icone: Icone, texte, fond }) => (
            <li className={`flex gap-4 rounded-3xl p-5 text-lg font-bold leading-snug lg:flex-col lg:gap-10 ${fond}`} key={texte}>
              <Icone aria-hidden="true" className="h-7 w-7 shrink-0" />
              {t(texte)}
            </li>
          ))}
        </ul>

        <p className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
          <strong className="block text-xl font-bold">{t("GradeTrack est en démonstration")}</strong>
          <span className="mt-1 block max-w-prose text-pretty text-indigo-50">
            {t("N’y mettez pas encore de vraies notes, ni de vraies photos d’élèves. Les données d’essai peuvent être effacées.")}
          </span>
        </p>

        <Bloc icone={Database} titre={t("Ce que nous gardons")}>
          <Liste lignes={DONNEES} t={t} />
          <p className="mt-4 max-w-prose text-pretty">
            {t("Ces données servent au suivi scolaire, et à rien d’autre. Le nom et l’adresse e-mail sont nécessaires pour ouvrir un compte. Tout le reste dépend de ce que vous ou votre école ajoutez.")}
          </p>
        </Bloc>

        <Bloc icone={Eye} titre={t("Qui voit quoi")}>
          <TableauAcces t={t} />
          <ul className="mt-4 max-w-prose list-disc space-y-2 pl-5">
            <li>{t("Un parent ne voit rien tant que l’élève ne l’a pas accepté. L’école ne voit que ses propres notes, et seulement si l’élève a rejoint une de ses classes.")}</li>
            <li>{t("La direction lit un message seulement s’il est signalé, avec les trois messages qui le précèdent.")}</li>
            <li>{t("Les questions et les réponses de l’entraide sont lues, avec le nom de leur auteur, par les élèves et les professeurs de la classe et par la direction. Les parents ne les voient pas.")}</li>
            <li>{t("La personne qui administre GradeTrack a un accès technique à la base de données, pour la réparer et la protéger.")}</li>
          </ul>
        </Bloc>

        <Bloc fond="bg-sable" icone={Sparkles} titre={t("Eureka, notre IA")}>
          <div className="max-w-prose space-y-3 text-pretty">
            <p>{t("Eureka reçoit le texte ou la photo du cours, vos questions, vos réponses aux exercices et, pour un planning validé, les matières, les durées et le travail à faire.")}</p>
            <p>{t("GradeTrack ne lui envoie jamais votre nom, votre adresse e-mail ni vos notes. Pour adapter les fiches et les quiz, elle reçoit seulement un niveau : bases, consolider ou approfondir. N’écrivez pas non plus d’informations privées dans vos questions ou vos cours.")}</p>
            <p>{t("Quand vous cherchez plus loin, Eureka reçoit les mots cherchés et votre classe. Ces mots, sans rien sur vous, partent aussi vers Vikidia, Wikipédia, Wikiversité et Wikilivres.")}</p>
            <p>{t("Quand vous ouvrez un site dans GradeTrack, ce site voit votre visite, comme dans un nouvel onglet.")}</p>
            <p>{t("Eureka ne décide de rien. Les moyennes, les rangs et les alertes viennent de calculs simples, et une personne de l’école prend les décisions.")}</p>
          </div>
        </Bloc>

        <Bloc icone={HandHeart} titre={t("Avant {0} ans", AGE_SANS_PARENT)}>
          <p className="max-w-prose text-pretty">
            {t("Un élève de moins de {0} ans crée son compte avec l’accord d’un parent ou d’un tuteur. Ce parent peut demander à voir ou à effacer les données de l’enfant.", AGE_SANS_PARENT)}
          </p>
        </Bloc>

        <Bloc icone={Server} titre={t("Les services que nous utilisons")}>
          <Liste lignes={SERVICES} t={t} />
          <p className="mt-4 max-w-prose text-pretty">
            {t("Ces services sont hors du Bénin. Avant d’accueillir de vrais élèves, GradeTrack devra demander l’autorisation de l’autorité béninoise pour ce transfert.")}
          </p>
        </Bloc>

        <Bloc icone={Clock} titre={t("Combien de temps")}>
          <Liste lignes={DUREES} t={t} />
        </Bloc>

        <Bloc icone={Cookie} titre={t("Sur votre appareil")}>
          <p className="max-w-prose text-pretty">
            {t("GradeTrack y garde votre connexion, votre langue, vos fichiers PDF et quelques réglages. Il n’y a aucun cookie de publicité ni de mesure d’audience. Sur un appareil partagé, déconnectez-vous ; pour effacer aussi les PDF, videz les données du site dans le navigateur.")}
          </p>
        </Bloc>

        <Bloc fond="bg-sauge" icone={ShieldCheck} titre={t("Vos droits")}>
          <Liste lignes={DROITS} t={t} />
          <p className="mt-4 max-w-prose text-pretty">
            {t("Si une fuite touche vos données, nous vous prévenons sans attendre, ainsi que l’autorité.")}
          </p>
        </Bloc>

        <Bloc icone={Mail} titre={t("Nous écrire, ou se plaindre")}>
          <div className="max-w-prose space-y-3 text-pretty">
            {RESPONSABLE ? <p>{t("Responsable des données : {0}.", RESPONSABLE)}</p> : null}
            {CONTACT ? (
              <p>
                <a className={boutonPrincipal} href={`mailto:${CONTACT}`}>
                  <Mail aria-hidden="true" className="h-4 w-4" />
                  {CONTACT}
                </a>
              </p>
            ) : null}
            {RESPONSABLE && CONTACT ? null : (
              <p>{t("Le nom et l’adresse du responsable seront publiés ici avant l’accueil de vrais élèves.")}</p>
            )}
            <p>
              {t("Vous pouvez aussi saisir l’Autorité de protection des données personnelles du Bénin (APDP) :")}{" "}
              <a className="font-bold text-indigo-700 hover:text-indigo-900" href="https://apdp.bj" rel="noopener noreferrer" target="_blank">
                apdp.bj
              </a>
            </p>
            <p className="text-sm text-slate-700">{t("Loi appliquée : Code du numérique du Bénin (loi n° 2017-20), livre V.")}</p>
          </div>
        </Bloc>
      </main>
    </div>
  );
}

function Bloc({ icone: Icone, titre, children, fond = "bg-indigo-50" }: { icone: LucideIcon; titre: string; children: ReactNode; fond?: string }) {
  return (
    <section className={`rounded-3xl p-5 sm:p-8 ${fond}`}>
      <h2 className="mb-4 flex items-center gap-3 text-2xl font-bold sm:text-3xl">
        <Icone aria-hidden="true" className="h-6 w-6 shrink-0" />
        {titre}
      </h2>
      {children}
    </section>
  );
}

function Liste({ lignes, t }: { lignes: [string, string][]; t: Traducteur }) {
  return (
    <dl className="divide-y divide-slate-200 rounded-2xl bg-white px-4 sm:px-5">
      {lignes.map(([nom, detail]) => (
        <div className="py-3.5 sm:grid sm:grid-cols-[14rem_1fr] sm:gap-6" key={nom}>
          <dt className="font-bold">{t(nom)}</dt>
          <dd className="text-pretty text-slate-800">{t(detail)}</dd>
        </div>
      ))}
    </dl>
  );
}

const ACCES: Record<Acces, { icone: LucideIcon; nom: string; style: string }> = {
  oui: { icone: Check, nom: "Oui", style: "bg-sauge text-indigo-900" },
  non: { icone: Minus, nom: "Non", style: "text-slate-500" },
  signales: { icone: Flag, nom: "Seulement s’ils sont signalés", style: "bg-sable text-indigo-900" },
};

function TableauAcces({ t }: { t: Traducteur }) {
  return (
    <table className="w-full table-fixed rounded-2xl bg-white text-left">
      <caption className="sr-only">{t("Qui voit quoi")}</caption>
      <thead>
        <tr>
          <th className="w-[34%] p-3 sm:w-2/5 sm:px-5" scope="col">
            <span className="sr-only">{t("Données")}</span>
          </th>
          {PUBLICS.map((p) => (
            <th className="px-0.5 py-3 text-center text-xs font-bold sm:text-base" key={p} scope="col">
              {t(p)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 border-t border-slate-200">
        {QUI_VOIT.map(({ quoi, acces }) => (
          <tr key={quoi}>
            <th className="p-3 text-sm font-semibold sm:px-5 sm:text-base" scope="row">
              {t(quoi)}
            </th>
            {acces.map((a, i) => {
              const { icone: Icone, nom, style } = ACCES[a];
              return (
                <td className="py-3 text-center" key={PUBLICS[i]}>
                  <span className={`inline-grid h-9 w-9 place-items-center rounded-full ${style}`}>
                    <Icone aria-hidden="true" className="h-5 w-5" />
                    <span className="sr-only">{t(nom)}</span>
                  </span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
