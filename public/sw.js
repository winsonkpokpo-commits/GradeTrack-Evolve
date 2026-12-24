/* Hors connexion, montre une page claire au lieu de l'erreur du navigateur.
   Rien d'autre n'est gardé : ni note, ni message, ni cours, car un téléphone se prête. */
const CACHE = "hors-ligne-2";
const PAGE = "/hors-ligne.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(PAGE, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const noms = await caches.keys();
      await Promise.all(noms.filter((nom) => nom.startsWith("hors-ligne-") && nom !== CACHE).map((nom) => caches.delete(nom)));
      // La page est demandée sans attendre le réveil de ce script.
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(event.request));
      } catch {
        return (await caches.match(PAGE)) || Response.error();
      }
    })(),
  );
});
