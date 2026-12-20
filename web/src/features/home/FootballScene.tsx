import { useId, type CSSProperties } from "react";
import type { footballArt } from "./football";
import "./football.css";

type Matchup = NonNullable<ReturnType<typeof footballArt>>;

// All paint servers are local to the card so a carousel can show several games.
function Helmet({ id, club, flip }: { id: string; club: Matchup["home"]; flip?: boolean }) {
  const shell = "M31 268C-15 110 82 21 191 19C306 17 369 76 381 166L365 180L287 194L290 239L318 323L286 368L206 358L161 302L64 287Q38 284 31 268Z";
  const bars = "M286 211L321 270L414 279Q436 280 430 305L409 375Q406 390 382 387L307 372L245 288M283 285L318 345L418 356M326 272L366 384M404 279L376 386M312 314L425 325";
  const paint = (key: string) => `url(#${id}-${key})`;
  return (
    <g transform={flip ? "translate(914 0) scale(-1 1)" : undefined}>
      <defs>
        <radialGradient id={id+"-shell"} cx=".55" cy=".03" r=".86">
          <stop stopColor="white" /><stop offset=".09" stopColor={club.color} />
          <stop offset=".58" stopColor={club.color} /><stop offset="1" stopColor="black" />
        </radialGradient>
        <linearGradient id={id+"-steel"} x2=".1" y2="1">
          <stop stopColor="white" /><stop offset=".2" stopColor="slategray" />
          <stop offset=".43" stopColor="white" /><stop offset=".54" stopColor="lightslategray" />
          <stop offset=".85" stopColor="dimgray" /><stop offset="1" stopColor="white" />
        </linearGradient>
        <linearGradient id={id+"-shine"} x2=".2" y2="1">
          <stop stopColor="white" stopOpacity=".65" /><stop offset=".45" stopColor="white" stopOpacity="0" />
          <stop offset="1" stopOpacity=".7" />
        </linearGradient>
      </defs>
      <path d="M40 256Q30 100 224 86L357 158L370 222L330 266L291 364L167 297L71 290Z" stroke="black" strokeWidth="9" />
      <path d="M267 204L356 183Q358 225 388 250L350 257L272 242Z" fill={club.color} opacity=".55"/>
      <path d={shell} fill={paint("shell")} stroke={club.color} strokeWidth="7" />
      <path d={shell} fill={paint("shine")} stroke={paint("steel")} strokeWidth="3" />
      <path d="M43 127Q131 -15 307 58Q152 8 43 127" fill="white" opacity=".7"/>
      <path d="M219 23Q321 40 350 174L371 166Q346 53 219 23" fill="white" opacity=".85"/>
      <path d="M20 223Q159 266 286 200L290 230Q135 267 29 248Z" opacity=".17" />
      <path d="M45 241L141 265L189 328L178 305L204 277M275 115L278 151L316 157M57 265L145 288L170 318" stroke="black" strokeOpacity=".45" strokeWidth="4" fill="none"/>
      <path d="M282 185L376 163L370 180L289 199Z" fill={paint("steel")} />
      <path d="M226 51L254 61L261 76L239 70ZM103 66L131 51L155 49L131 59Z" fill="black" opacity=".7"/>
      <g transform={flip ? "translate(302 0) scale(-1 1)" : undefined}>
        <text x="151" y="188" fontSize="86" fontFamily="system-ui, sans-serif" fontWeight="950" textAnchor="middle" letterSpacing="-6" transform="rotate(-9 151 155)" stroke="black" strokeWidth="6" strokeOpacity=".38" paintOrder="stroke" fill="white">{club.code}</text>
      </g>
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path d={bars} stroke="black" strokeWidth="19"/>
        <path d={bars} stroke={paint("steel")} strokeWidth="11"/>
        <path d={bars} stroke="white" strokeOpacity=".54" strokeWidth="2" transform="translate(0 -3)"/>
      </g>
      <circle cx="227" cy="247" r="20" stroke={paint("steel")} strokeWidth="5"/>
      <circle cx="227" cy="247" r="12" stroke={club.color} strokeWidth="2"/>
      {[[284,207],[246,288],[180,268],[55,259]].map(([x,y])=><circle key={x} cx={x} cy={y} r="9" fill={paint("steel")} stroke="black" strokeWidth="2"/>)}
    </g>
  );
}

export function FootballScene({ game, featured = false }: { game: Matchup; featured?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const style = { "--away": game.away.color, "--home": game.home.color } as CSSProperties;
  return (
    <span className="football-scene" aria-hidden="true" style={style} data-team={game.home.code}>
      <svg viewBox="0 0 914 460" focusable="false">
        <ellipse cx="457" cy="403" rx="390" ry="32" opacity=".54" />
        <Helmet id={id+"a"} club={game.away} />
        <Helmet id={id+"h"} club={game.home} flip />
        {featured && <path d="M457 208V413" stroke="white" strokeWidth="2" opacity=".18" />}
      </svg>
    </span>
  );
}
