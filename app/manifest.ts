import type { MetadataRoute } from "next";

/** Ce qui permet d'installer GradeTrack sur l'écran d'accueil. `id` ne doit plus changer. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "GradeTrack",
    short_name: "GradeTrack",
    description: "Notes, devoirs, révisions et bulletins des collèges et lycées, dans un seul espace.",
    lang: "fr",
    // Une personne connectée est envoyée de là vers son espace, quel que soit son rôle.
    start_url: "/login",
    scope: "/",
    display: "standalone",
    background_color: "#12294b",
    theme_color: "#12294b",
    categories: ["education"],
    icons: [
      { src: "/icones/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/app-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icones/app-masque-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
