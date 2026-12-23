/** Affiché dès le clic, le temps que la page arrive : même cadre, contenu en attente. */
export function ChargementPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <p className="sr-only" role="status">
        Chargement de la page…
      </p>
      <div aria-hidden="true" className="hidden bg-indigo-950 lg:fixed lg:inset-y-0 lg:left-0 lg:block lg:w-64" />
      <div aria-hidden="true" className="lg:pl-64">
        <div className="h-[4.5rem] border-b border-slate-200 bg-white" />
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 motion-safe:animate-pulse sm:px-6 lg:px-8">
          <div className="h-20 rounded-2xl bg-slate-200" />
          <div className="h-64 rounded-2xl bg-slate-200" />
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="h-40 rounded-2xl bg-slate-200" />
            <div className="h-40 rounded-2xl bg-slate-200" />
          </div>
        </div>
      </div>
    </div>
  );
}
