/** De 0 à 20, sur fond bleu nuit : où l'on est (barre), où l'on veut arriver (trait blanc). */
export function Regle({ moyenne, objectif }: { moyenne: number | null; objectif: number }) {
  const place = (n: number) => `${(Math.max(0, Math.min(20, n)) / 20) * 100}%`;
  return (
    <div
      role="img"
      aria-label={`${moyenne === null ? "Pas encore de moyenne" : `Moyenne ${moyenne.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} sur 20`}, objectif ${objectif.toLocaleString("fr-FR")} sur 20`}
    >
      <div className="relative h-7 text-sm font-semibold">
        <span
          className="absolute whitespace-nowrap"
          style={{ left: place(objectif), translate: objectif > 17 ? "-100%" : "-50%" }}
        >
          Objectif {objectif.toLocaleString("fr-FR")}
        </span>
      </div>
      <div className="relative h-3 rounded-full bg-indigo-700">
        {moyenne === null ? null : (
          <span className="block h-full rounded-full bg-sauge-clair" style={{ width: place(moyenne) }} />
        )}
        <span className="absolute -inset-y-1.5 w-0.5 -translate-x-1/2 bg-white" style={{ left: place(objectif) }} />
      </div>
      <div className="mt-2 flex justify-between text-sm text-indigo-100">
        <span>0</span>
        <span>10</span>
        <span>20</span>
      </div>
    </div>
  );
}
