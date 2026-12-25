"use client";

import { useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { QrCode } from "lucide-react";
import { encode } from "uqr";

import { formaterCode } from "@/lib/api/code-classe";
import { lienClasse } from "@/lib/ecole/lien-classe";
import { useT } from "@/lib/langue/contexte";

/** Marge blanche exigée par les lecteurs : 4 modules. */
const MARGE = 4;

function CodeQr({ texte, titre }: { texte: string; titre: string }) {
  const { taille, trace } = useMemo(() => {
    const { data, size } = encode(texte, { ecc: "M", border: 0 });
    const carres = data.flatMap((ligne, y) =>
      ligne.flatMap((noir, x) => (noir ? [`M${x + MARGE} ${y + MARGE}h1v1h-1z`] : [])),
    );
    return { taille: size + 2 * MARGE, trace: carres.join("") };
  }, [texte]);
  return (
    <svg
      aria-label={titre}
      className="mx-auto block w-full max-w-72"
      role="img"
      shapeRendering="crispEdges"
      viewBox={`0 0 ${taille} ${taille}`}
    >
      {/* Noir sur blanc en toutes circonstances : un QR inversé se lit mal. */}
      <rect fill="#fff" height={taille} width={taille} />
      <path d={trace} fill="#000" />
    </svg>
  );
}

/** Bouton et affiche (écran ou papier) pour entrer dans la classe en scannant. */
export function AfficheClasse({
  code,
  classeNom,
  etablissementNom,
  className,
}: {
  code: string;
  classeNom: string;
  etablissementNom: string;
  className: string;
}) {
  const t = useT();
  const dialogue = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => dialogue.current?.showModal()}
        className={`${className} inline-flex items-center gap-2`}
      >
        <QrCode aria-hidden="true" className="h-4 w-4" />
        {t("Afficher le QR code")}
      </button>
      {/* Hors de la page : à l'impression, seule l'affiche reste. */}
      {createPortal(
        <dialog
          ref={dialogue}
          aria-labelledby="affiche-classe-titre"
          className="imprimable affiche-classe modern-dialog m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-6 text-center text-slate-900 shadow-2xl"
        >
          <p className="text-sm font-medium text-slate-700">{etablissementNom}</p>
          <h2 id="affiche-classe-titre" className="text-2xl font-bold">
            {t("Rejoindre la classe {0}", classeNom)}
          </h2>
          <CodeQr
            texte={lienClasse(window.location.origin, code)}
            titre={t("QR code pour rejoindre la classe {0}", classeNom)}
          />
          <p className="text-sm text-slate-800">
            {t("Scannez avec l’appareil photo du téléphone, ou saisissez ce code dans « Mon école » sur")}{" "}
            <span className="inline-block max-w-full break-words font-semibold">{window.location.host}</span> :
          </p>
          <p className="mt-2 font-mono text-3xl font-bold tracking-widest">{formaterCode(code)}</p>
          <div className="affiche-actions mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => window.print()} className={className}>
              {t("Imprimer")}
            </button>
            <button type="button" onClick={() => dialogue.current?.close()} className={className}>
              {t("Fermer")}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
