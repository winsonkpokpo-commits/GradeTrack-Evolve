/** La marque : un G qui s'allume, avec l'étincelle d'Eureka. Même tracé que les icônes de l'application. */
export function Logo({ clair = false }: { clair?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg aria-hidden="true" className="h-10 w-10 shrink-0" viewBox="0 0 48 48">
        <rect className={clair ? "fill-white" : "fill-indigo-900"} height="48" rx="13" width="48" />
        <path
          className={clair ? "stroke-indigo-900" : "stroke-white"}
          d="M25.5 11.8A13 13 0 1 0 36 27.5H25.5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="5.5"
        />
        <path
          d="M36.5 6.5c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7z"
          fill={clair ? "#8f3f26" : "#f2c879"}
        />
      </svg>
      <span className="text-lg font-extrabold tracking-tight">GradeTrack</span>
    </span>
  );
}
