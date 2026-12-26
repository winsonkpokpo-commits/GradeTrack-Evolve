/** Pour toutes les adresses. La règle sur les scripts change à chaque visite : middleware.ts. */
const PROTECTIONS = {
  // Personne ne peut afficher GradeTrack dans son propre site pour piéger un clic.
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  // Un autre site ne voit que le domaine, jamais la page d’un élève.
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // Les photos passent par le choix de fichier, qui n’a pas besoin de cette permission.
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  headers: async () => [
    { source: "/:chemin*", headers: Object.entries(PROTECTIONS).map(([key, value]) => ({ key, value })) },
  ],
  experimental: {
    // Une page déjà ouverte se réaffiche aussitôt pendant 30 secondes. Ses données
    // viennent de l'API et sont relues à chaque affichage.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
