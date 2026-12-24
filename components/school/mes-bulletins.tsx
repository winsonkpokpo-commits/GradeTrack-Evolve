"use client";

import { useEffect, useState } from "react";
import { FileText } from "lucide-react";

import { DialogueBulletins, type BulletinIllustre } from "@/components/school/bulletin-imprimable";
import { boutonPrincipal } from "@/components/ui/boutons";
import { fetchMesBulletins, type BulletinPublie } from "@/lib/api/bulletins";
import { fetchImagesFamille } from "@/lib/api/fiches";
import { DISTINCTIONS } from "@/lib/classe/bulletin";
import { afficherMoyenne, afficherRang } from "@/lib/classe/moyennes";
import { useT } from "@/lib/langue/contexte";

/** Bulletins publiés par l'école, pour l'élève ou son parent. Rien tant qu'il n'y en a pas. */
export function MesBulletins({ eleveId }: { eleveId?: string }) {
  const t = useT();
  const [bulletins, setBulletins] = useState<BulletinPublie[]>([]);
  const [erreur, setErreur] = useState(false);
  const [ouvert, setOuvert] = useState<BulletinIllustre | null>(null);
  const [ouverture, setOuverture] = useState(false);

  async function ouvrir({ id, contenu }: BulletinPublie) {
    setOuverture(true);
    // Sans les images, le bulletin s'affiche quand même.
    const images = await fetchImagesFamille(eleveId).catch(() => null);
    const ecole = images?.bulletins[id] ?? "";
    setOuvert({ contenu, logo: images?.logos[ecole], photo: images?.photos[ecole] });
    setOuverture(false);
  }

  useEffect(() => {
    let actif = true;
    fetchMesBulletins(eleveId)
      .then((liste) => actif && setBulletins(liste))
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, [eleveId]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        {t("Les bulletins n’ont pas pu être chargés. Actualisez la page dans un instant.")}
      </p>
    );
  }
  if (bulletins.length === 0) return null;

  return (
    <section className="rounded-3xl bg-sable p-5 sm:p-7">
      <h2 className="text-2xl font-bold">{t("Bulletins")}</h2>
      <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white px-4">
        {bulletins.map((bulletin) => {
          const c = bulletin.contenu;
          return (
            <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={bulletin.id}>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {t(c.periode.nom)}, {c.classe.nom}
                  {c.annee ? <span className="font-normal text-slate-600">, {c.annee}</span> : null}
                </p>
                <p className="text-sm tabular-nums text-slate-700">
                  {t("Moyenne {0}/20, {1} sur {2}{3}", afficherMoyenne(c.moyenne, t), afficherRang(c.rang, c.ex_aequo, t), c.classe.classes, c.distinction ? `, ${t(DISTINCTIONS[c.distinction])}` : "")}
                </p>
              </div>
              <button
                aria-label={t("Voir le bulletin : {0}{1}", c.periode.nom, c.annee ? `, ${c.annee}` : "")}
                className={boutonPrincipal}
                disabled={ouverture}
                onClick={() => void ouvrir(bulletin)}
                type="button"
              >
                <FileText aria-hidden="true" className="h-4 w-4" />
                {t("Voir le bulletin")}
              </button>
            </li>
          );
        })}
      </ul>
      {ouvert ? <DialogueBulletins bulletins={[ouvert]} onFermer={() => setOuvert(null)} /> : null}
    </section>
  );
}
