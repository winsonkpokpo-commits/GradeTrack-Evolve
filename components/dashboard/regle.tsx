/** Une règle d'écolier de 0 à 20 : où l'on est, où l'on veut arriver. */
export function Regle({ moyenne, objectif }: { moyenne: number | null; objectif: number }) {
  const place = (n: number) => `${(Math.max(0, Math.min(20, n)) / 20) * 100}%`;
  return (
    <div
      role="img"
      aria-label={`${moyenne === null ? "Pas encore de moyenne" : `Moyenne ${moyenne.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} sur 20`}, objectif ${objectif.toLocaleString("fr-FR")} sur 20`}
      className="mt-5 px-2"
    >
      <div className="relative h-4">
        {moyenne === null ? null : (
          <span className="absolute bottom-0 -translate-x-1/2 text-indigo-700" style={{ left: place(moyenne) }}>
            <svg className="block h-4 w-5" viewBox="0 0 20 16" fill="currentColor">
              <path d="M1 0h18L10 15z" />
            </svg>
          </span>
        )}
      </div>
      <div className="regle -mx-2 rounded-md border border-amber-400 bg-amber-200 px-2 pb-1">
        <div className="regle-traits relative h-3.5" />
        <div className="relative h-5 text-sm font-semibold text-amber-950">
          {[0, 5, 10, 15, 20].map((n) => (
            <span
              key={n}
              className={`absolute ${n === 0 ? "" : n === 20 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: place(n) }}
            >
              {n}
            </span>
          ))}
        </div>
      </div>
      <div className="relative mt-1 h-9 text-sm font-semibold text-emerald-900">
        <svg className="absolute top-0 h-3 w-4 -translate-x-1/2" style={{ left: place(objectif) }} viewBox="0 0 16 12" fill="currentColor">
          <path d="M8 0l8 12H0z" />
        </svg>
        <span
          className="absolute top-3 whitespace-nowrap"
          style={{ left: place(objectif), translate: objectif > 17 ? "-85%" : "-50%" }}
        >
          Objectif {objectif.toLocaleString("fr-FR")}
        </span>
      </div>
    </div>
  );
}
