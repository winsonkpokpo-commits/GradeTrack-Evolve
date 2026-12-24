import Image from "next/image";

/**
 * Eureka, l'IA de GradeTrack : une ampoule de lumière qui salue, dans son médaillon de nuit.
 * `visage` : cadrage serré pour les petites tailles. Son halo bat quand elle travaille. Décorative.
 */
export function Eureka({ className = "", active = false, visage = false }: { className?: string; active?: boolean; visage?: boolean }) {
  const cote = visage ? 144 : 640;
  return (
    <span aria-hidden="true" className={`relative block shrink-0 ${className}`}>
      {active ? <span className="absolute -inset-1 rounded-full bg-amber-400 motion-safe:animate-pulse" /> : null}
      <Image
        alt=""
        className="relative h-auto w-full rounded-full"
        height={cote}
        src={visage ? "/eureka-visage.webp" : "/eureka.webp"}
        unoptimized
        width={cote}
      />
    </span>
  );
}

/** Une étudiante qui a réussi. Coupée au buste : à poser contre le bas de son cadre. Décorative. */
export function Etudiante({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" strokeLinecap="round" strokeLinejoin="round" viewBox="4 16 192 170">
      <path d="M66 134C48 122 38 100 36 72M134 134c18-12 28-34 30-62" stroke="#6b3f2a" strokeWidth="13" />
      <path d="M67 135c-10-7-17-16-22-28M133 135c10-7 17-16 22-28" stroke="#1f4a7c" strokeWidth="20" />
      <path d="M60 200v-52c0-14 9-22 22-22h36c13 0 22 8 22 22v52z" fill="#1f4a7c" />
      <path d="M86 126l14 17 14-17z" fill="#fff" />
      <path d="M92 110h16v16c0 5-16 5-16 0z" fill="#5a3322" />
      <path d="M74 129v70M126 129v70" stroke="#f2c879" strokeLinecap="butt" strokeWidth="8" />
      <path d="M70 80c-4-30 12-44 30-44s34 14 30 44z" fill="#1b1a22" />
      <circle cx="100" cy="33" fill="#1b1a22" r="12" />
      <ellipse cx="100" cy="84" fill="#6b3f2a" rx="27" ry="32" />
      <circle cx="72" cy="86" fill="#6b3f2a" r="6" />
      <circle cx="128" cy="86" fill="#6b3f2a" r="6" />
      <path d="M71 78c2-24 15-32 29-32s27 8 29 32c-9-4-16-12-19-16-8 8-24 15-39 16z" fill="#1b1a22" />
      <path d="M84 84c2-4 8-4 10 0M106 84c2-4 8-4 10 0" stroke="#1b1a22" strokeWidth="3.5" />
      <path d="M87 95h26c0 9-5 14-13 14s-13-5-13-14z" fill="#fff" />
      <path d="M92 106c4-4 12-4 16 0-2 2-5 3-8 3s-6-1-8-3z" fill="#d9674a" />
      <g transform="rotate(-14 34 52)">
        <rect fill="#fff" height="32" rx="4" stroke="#12294b" strokeWidth="3" width="42" x="14" y="34" />
        <path d="M23 51l6 6 14-14" stroke="#1c5f56" strokeWidth="5" />
      </g>
      <circle cx="164" cy="66" fill="#6b3f2a" r="9" />
      <path d="M164 60V46" stroke="#6b3f2a" strokeWidth="6" />
      <path d="M178 40l7-7M184 56h9M164 32v-9" stroke="#8f3f26" strokeWidth="4" />
    </svg>
  );
}
