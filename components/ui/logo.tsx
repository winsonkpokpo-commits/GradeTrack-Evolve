/** La marque : pastille « GT » et nom. */
export function Logo({ clair = false }: { clair?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-extrabold ${
          clair ? "bg-white text-indigo-900" : "bg-indigo-900 text-white"
        }`}
      >
        GT
      </span>
      <span className="text-lg font-extrabold tracking-tight">GradeTrack</span>
    </span>
  );
}
