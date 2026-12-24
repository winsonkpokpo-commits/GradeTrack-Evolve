import { useId } from "react";

const ETINCELLE = "M0-11c1.5 7.5 3.5 9.5 11 11-7.5 1.5-9.5 3.5-11 11-1.5-7.5-3.5-9.5-11-11 7.5-1.5 9.5-3.5 11-11z";

/** Eureka, l'IA de GradeTrack : une petite ampoule aux grands yeux. Sa lueur bat quand elle travaille. Décorative. */
export function Eureka({ className = "", active = false }: { className?: string; active?: boolean }) {
  // Plusieurs Eureka peuvent être sur la même page : chacune a ses propres dégradés.
  const id = useId().replace(/\W/g, "");
  const [verre, oeil, culot] = ["verre", "oeil", "culot"].map((nom) => `${nom}-${id}`);

  return (
    <svg aria-hidden="true" className={`shrink-0 ${className}`} fill="none" strokeLinecap="round" viewBox="14 0 172 198">
      <defs>
        <radialGradient cx=".36" cy=".26" id={verre} r=".9">
          <stop offset="0" stopColor="#fffdf0" />
          <stop offset=".45" stopColor="#ffe08a" />
          <stop offset="1" stopColor="#f7ae48" />
        </radialGradient>
        <radialGradient cx=".5" cy=".75" id={oeil} r=".8">
          <stop offset="0" stopColor="#4b6fa5" />
          <stop offset=".6" stopColor="#1a2c52" />
          <stop offset="1" stopColor="#0d1836" />
        </radialGradient>
        <radialGradient cx=".38" cy=".22" id={culot} r=".9">
          <stop offset="0" stopColor="#5f93c9" />
          <stop offset=".55" stopColor="#2f659f" />
          <stop offset="1" stopColor="#1b4272" />
        </radialGradient>
      </defs>
      <circle className={active ? "motion-safe:animate-pulse" : undefined} cx="100" cy="88" fill="#ffd98a" opacity=".45" r="84" />
      <ellipse cx="100" cy="191" fill="#12294b" opacity=".13" rx="36" ry="5" />
      <path d="M44 108q-20 2-24-18M156 108q20 2 24-18" stroke="#f3a945" strokeWidth="13" />
      <path d="M88 172v12M112 172v12" stroke="#1b4272" strokeWidth="12" />
      <path d="M100 26c-37 0-62 26-62 59 0 30 24 44 32 60h60c8-16 32-30 32-60 0-33-25-59-62-59z" fill={`url(#${verre})`} />
      <rect fill={`url(#${culot})`} height="34" rx="15" width="64" x="68" y="142" />
      <path d="M71 154h58M72 164h56" opacity=".8" stroke="#a9dcd3" strokeWidth="4" />
      <path d="M54 74c4-16 14-26 28-31" opacity=".85" stroke="#fff" strokeWidth="9" />
      <circle cx="51" cy="90" fill="#fff" opacity=".85" r="4.5" />
      <path d="M100 27C98 14 104 6 114 4c3 11-2 20-14 23z" fill="#4fae9d" />
      <path d="M100 27C96 17 88 13 79 14c1 9 9 15 21 13z" fill="#2f8f80" />
      {[76, 124].map((x) => (
        <g key={x} transform={`translate(${x} 94)`}>
          <ellipse fill={`url(#${oeil})`} rx="12.6" ry="15.4" />
          <circle cx="-4.4" cy="-6" fill="#fff" r="5" />
          <circle cx="4.4" cy="6.6" fill="#fff" r="2.5" />
        </g>
      ))}
      <path d="M92 108q8 3 16 0c0 8-3.5 12-8 12s-8-4-8-12z" fill="#8c2f39" />
      <path d="M95 116.5q5-4.5 10 0-2 3.5-5 3.5t-5-3.5z" fill="#ff8f8f" />
      <g fill="#f4775f" opacity=".45">
        <ellipse cx="61" cy="114" rx="10" ry="6.5" />
        <ellipse cx="139" cy="114" rx="10" ry="6.5" />
      </g>
      <path d={ETINCELLE} fill="#fff" transform="translate(172 42)" />
    </svg>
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
