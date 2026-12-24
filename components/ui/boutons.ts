/** Apparence commune des actions : un bouton se voit comme un bouton, même quand c'est un lien. */
const base =
  "inline-flex items-center justify-center gap-1.5 font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60";
const grand = `${base} min-h-11 rounded-xl px-4 py-2 text-sm`;
const petit = `${base} min-h-9 rounded-lg px-3 py-1.5 text-xs`;

const action = "border border-indigo-200 bg-indigo-50 text-indigo-800 hover:border-indigo-300 hover:bg-indigo-100";
const neutre = "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50";

/** L'action principale d'un écran. */
export const boutonPrincipal = `${grand} bg-indigo-900 text-white hover:bg-indigo-700`;
export const boutonAction = `${grand} ${action}`;
export const boutonNeutre = `${grand} ${neutre}`;
/** Dans un encadré d'erreur. */
export const boutonErreur = `${grand} border border-red-300 bg-white text-red-900 hover:bg-red-100`;
export const petitAction = `${petit} ${action}`;
export const petitNeutre = `${petit} ${neutre}`;
export const petitDanger = `${petit} border border-red-700 bg-red-700 text-white hover:bg-red-800`;
/** Sur une photo ou un bloc bleu nuit. */
export const boutonClair = `${grand} bg-white text-indigo-900 hover:bg-sauge focus-visible:outline-white`;
export const boutonNuit = `${grand} bg-indigo-700 text-white hover:bg-indigo-600 focus-visible:outline-white`;
