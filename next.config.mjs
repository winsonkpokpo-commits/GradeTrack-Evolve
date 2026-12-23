/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Une page déjà ouverte se réaffiche aussitôt pendant 30 secondes. Ses données
    // viennent de l'API et sont relues à chaque affichage.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
