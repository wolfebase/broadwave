import type { Airing } from "../../types";

// Illustration palette, independent of the user's interface accent.
const clubs = new Map([
  ["Arizona Cardinals", { code: "ARI", name: "Cardinals", color: "#97243e" }],
  ["Atlanta Falcons", { code: "ATL", name: "Falcons", color: "#bf2037" }],
  ["Baltimore Ravens", { code: "BAL", name: "Ravens", color: "#4d3290" }],
  ["Buffalo Bills", { code: "BUF", name: "Bills", color: "#184cc8" }],
  ["Carolina Panthers", { code: "CAR", name: "Panthers", color: "#058acc" }],
  ["Chicago Bears", { code: "CHI", name: "Bears", color: "#da481b" }],
  ["Cincinnati Bengals", { code: "CIN", name: "Bengals", color: "#f26318" }],
  ["Cleveland Browns", { code: "CLE", name: "Browns", color: "#dc4405" }],
  ["Dallas Cowboys", { code: "DAL", name: "Cowboys", color: "#244572" }],
  ["Denver Broncos", { code: "DEN", name: "Broncos", color: "#f36519" }],
  ["Detroit Lions", { code: "DET", name: "Lions", color: "#0089d5" }],
  ["Green Bay Packers", { code: "GB", name: "Packers", color: "#12925a" }],
  ["Houston Texans", { code: "HOU", name: "Texans", color: "#bd1d3c" }],
  ["Indianapolis Colts", { code: "IND", name: "Colts", color: "#125eb2" }],
  ["Jacksonville Jaguars", { code: "JAX", name: "Jaguars", color: "#098a90" }],
  ["Kansas City Chiefs", { code: "KC", name: "Chiefs", color: "#da2033" }],
  ["Las Vegas Raiders", { code: "LV", name: "Raiders", color: "#9ba4b1" }],
  ["Los Angeles Chargers", { code: "LAC", name: "Chargers", color: "#00a3e0" }],
  ["Los Angeles Rams", { code: "LAR", name: "Rams", color: "#1647cb" }],
  ["Miami Dolphins", { code: "MIA", name: "Dolphins", color: "#059b9f" }],
  ["Minnesota Vikings", { code: "MIN", name: "Vikings", color: "#793dc1" }],
  ["New England Patriots", { code: "NE", name: "Patriots", color: "#335788" }],
  ["New Orleans Saints", { code: "NO", name: "Saints", color: "#c5a573" }],
  ["New York Giants", { code: "NYG", name: "Giants", color: "#1743a2" }],
  ["New York Jets", { code: "NYJ", name: "Jets", color: "#16775d" }],
  ["Philadelphia Eagles", { code: "PHI", name: "Eagles", color: "#056c71" }],
  ["Pittsburgh Steelers", { code: "PIT", name: "Steelers", color: "#e3ac13" }],
  ["San Francisco 49ers", { code: "SF", name: "49ers", color: "#b30b16" }],
  ["Seattle Seahawks", { code: "SEA", name: "Seahawks", color: "#51ac31" }],
  ["Tampa Bay Buccaneers", { code: "TB", name: "Buccaneers", color: "#d33235" }],
  ["Tennessee Titans", { code: "TEN", name: "Titans", color: "#398fc8" }],
  ["Washington Commanders", { code: "WAS", name: "Commanders", color: "#8c2642" }],
]);

type Game = Pick<Airing, "title" | "subtitle" | "gameId">;

export function footballArt(game?: Game) {
  // A neutral site, a replay title or a short city name cannot identify a home team.
  if (!game?.gameId?.trim() || game.title !== "NFL Football") return null;
  const pair = game.subtitle?.split(/ (at) /);
  if (pair?.length !== 3) return null;
  const away = clubs.get(pair[0]);
  const home = clubs.get(pair[2]);
  if (!away || !home || away === home) return null;
  return { away, home, separator: pair[1] };
}
