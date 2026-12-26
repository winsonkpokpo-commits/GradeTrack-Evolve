"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";

import { Miniature } from "@/components/ui/apercu-lien";
import { boutonErreur, petitAction } from "@/components/ui/boutons";
import { ajouterLien, type SourceCarnet } from "@/lib/api/carnets";
import { fetchMatieres, type MatiereOption } from "@/lib/api/notes";
import { fetchRessources, type Ressource } from "@/lib/api/ressources";
import { codeDeMatiere, dAbord, lienDeRessource, memeAdresse } from "@/lib/ressources/carnet";
import { siteDe } from "@/lib/ressources/miniatures";
import { LIBELLES_MATIERES } from "@/lib/ressources/referentiel";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const messageErreur = (t: Traducteur, cause: unknown) => (cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue."));
const simplifier = (texte: string) => texte.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");

/** Le catalogue de GradeTrack, dans le carnet : un appui ajoute la ressource aux sources. */
export function RessourcesDuCarnet({
  carnetId,
  matiereId,
  sources,
  onAjout,
}: {
  carnetId: string;
  matiereId: string | null;
  sources: SourceCarnet[];
  onAjout: (source: SourceCarnet) => void;
}) {
  const t = useT();
  const [catalogue, setCatalogue] = useState<{ ressources: Ressource[]; matieres: MatiereOption[] } | null>(null);
  const [essai, setEssai] = useState(0);
  const [terme, setTerme] = useState("");
  const [envoiId, setEnvoiId] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    // Sans les matières, le catalogue reste utile : il n'est juste pas trié.
    Promise.all([fetchRessources(), fetchMatieres().catch(() => [])])
      .then(([ressources, matieres]) => {
        if (actif) setCatalogue({ ressources, matieres });
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(messageErreur(t, cause));
      });
    return () => {
      actif = false;
    };
  }, [essai, t]);

  const visibles = useMemo(() => {
    if (!catalogue) return [];
    const code = codeDeMatiere(matiereId, catalogue.matieres);
    const cherche = simplifier(terme.trim());
    return dAbord(catalogue.ressources, (r) => code !== null && r.matieres.includes(code)).filter((r) =>
      simplifier([r.titre, r.description ?? "", ...r.tags, ...r.matieres.map((m) => LIBELLES_MATIERES[m] ?? m)].join(" ")).includes(cherche),
    );
  }, [catalogue, matiereId, terme]);

  async function ajouter(ressource: Ressource) {
    setErreur(null);
    setEnvoiId(ressource.id);
    try {
      onAjout(await ajouterLien(carnetId, lienDeRessource(ressource)));
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoiId(null);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {erreur ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          <p>{t(erreur)}</p>
          {catalogue ? null : (
            <button
              className={`mt-3 ${boutonErreur}`}
              onClick={() => {
                setErreur(null);
                setEssai((n) => n + 1);
              }}
              type="button"
            >
              {t("Réessayer")}
            </button>
          )}
        </div>
      ) : null}
      {catalogue ? (
        <>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>{t("Chercher une ressource")}</span>
            <input
              className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              onChange={(event) => setTerme(event.target.value)}
              placeholder={t("Algèbre, dictée…")}
              type="search"
              value={terme}
            />
          </label>
          {visibles.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-sm text-slate-700" role="status">
              {t("Aucune ressource trouvée.")}
            </p>
          ) : (
            // Focalisable : la liste défile aussi au clavier.
            <ul aria-label={t("Ressources à ajouter")} className="max-h-96 space-y-2 overflow-y-auto overscroll-contain" tabIndex={0}>
              {visibles.map((ressource) => {
                const present = sources.some((source) => memeAdresse(source.url, ressource.url));
                return (
                  <li className="flex items-center gap-3 overflow-hidden rounded-2xl bg-white pr-3" key={ressource.id}>
                    <Miniature className="w-24" matiere={LIBELLES_MATIERES[ressource.matieres[0]] ?? ""} url={ressource.url} />
                    <span className="min-w-0 flex-1 py-2">
                      <span className="line-clamp-2 break-words text-sm font-semibold text-slate-900">{ressource.titre}</span>
                      <span className="block truncate text-xs text-slate-700">{siteDe(ressource.url)}</span>
                    </span>
                    {present ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-sauge px-2.5 py-1.5 text-xs font-semibold text-indigo-900">
                        <Check aria-hidden="true" className="h-4 w-4" />
                        {t("Ajoutée")}
                      </span>
                    ) : (
                      <button
                        aria-label={t("Ajouter {0}", ressource.titre)}
                        className={petitAction}
                        disabled={envoiId !== null}
                        onClick={() => void ajouter(ressource)}
                        type="button"
                      >
                        <Plus aria-hidden="true" className="h-4 w-4" />
                        {envoiId === ressource.id ? t("Ajout…") : t("Ajouter")}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-sm text-slate-700">
            {t("Eureka lit les articles de Vikidia, Wikipédia, Wikiversité et Wikilivres. Pour un autre site, collez un passage dans « Texte ».")}
          </p>
        </>
      ) : erreur ? null : (
        <p className="text-sm font-medium text-slate-700" role="status">
          {t("Chargement des ressources…")}
        </p>
      )}
    </div>
  );
}
