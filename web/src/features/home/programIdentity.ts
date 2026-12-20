import { categoryOf, isFiction, type Category } from "../../lib/guide.ts";
import type { Airing } from "../../types";
import { isGame, matchup } from "../sports/listing.ts";

type Program = Pick<Airing, "title" | "category" | "subtitle" | "gameId" | "episodeLabel" | "season" | "episode" | "originalAir">;

// XMLTV categories are free text. Use the station's explicit tags and never
// infer a league, sport or country from the language of the title.
export function homeCategory(a?: Program): Category {
  if (a?.gameId?.trim()) return "sports";
  if (!a?.title.trim()) return "other";
  const tags = a.category?.toLowerCase().split(/\s*[,;/]\s*/) ?? [];
  if (tags.some((tag) => /^(película|filme|cinéma|映画|电影|電影|فيلم|영화|фильм)$/.test(tag))) return "movies";
  if (!isFiction(a) && tags.some((tag) => /^(deportes?|esportes?|رياضة|スポーツ|体育|體育|스포츠|спорт|खेल)$/.test(tag))) return "sports";
  if (tags.some((tag) => /^(noticias|notícias|actualités|nachrichten|أخبار|الأخبار|نشرة|نشرة الأخبار|ニュース|新闻|新聞|뉴스|новости|समाचार)$/.test(tag))) return "news";
  return categoryOf(a);
}

// Preserve original names, spelling and separators in every visible label.
function pair(text?: string) {
  if (!text) return null;
  const parts = text.trim().split(/\s+(?:at|vs\.?|@|contra|versus|gegen|対|ضد)\s+/iu);
  if (parts.length !== 2) return null;
  return matchup({ title: parts.join(" vs ") });
}

export function homeHeading(a: Program) {
  if (homeCategory(a) === "sports" && isGame(a) && a.subtitle && pair(a.subtitle) && !pair(a.title)) {
    return { title: a.subtitle, subtitle: a.title };
  }
  return a;
}

// The series sets the palette while each episode varies the lighting.
function seed(name: string) {
  let value = 0;
  for (const letter of name.normalize()) value = (Math.imul(value, 31) + letter.codePointAt(0)!) >>> 0;
  return value;
}

function initials(name: string) {
  const words = name.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  return words.slice(0, 2).map((word) => (word.match(/^.\p{M}*/u)?.[0] ?? "").toUpperCase()).join("");
}

export function programArt(program: Program | undefined, station: string) {
  const kind = homeCategory(program);
  const title = program?.title.trim();
  const base = seed(title || station);
  const episode = program?.episode ? [program.season, program.episode].join("/") : "";
  const detail = seed(program?.subtitle || program?.episodeLabel || episode || program?.originalAir || title || station);
  const sides = program && kind === "sports" && isGame(program) ? pair(program.subtitle) ?? pair(program.title) : null;
  const letters = sides?.map(initials);
  const duel = letters?.[0] && letters[1] && letters[0] !== letters[1] ? letters : null;
  const motif = !title ? "signal" : kind === "news" ? "world" : kind === "sports" ? "arena"
    : kind === "kids" ? "orbit" : ["horizon", "eclipse", "orbit", "dunes"][base % 4];
  const mark = motif === "signal" ? station : !duel && motif === "arena" ? initials(title || "") : "";
  return { motif, hue: base % 360, turn: detail % 90, duel, mark };
}
