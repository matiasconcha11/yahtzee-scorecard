import { createGame, CATEGORIES, COLORS, filled, summary } from "./engine.js";
export function migrateLegacy(legacy, data) {
  if (
    data.game ||
    data.games.length ||
    !Array.isArray(legacy?.players) ||
    legacy.players.length < 1 ||
    legacy.players.length > 8 ||
    !legacy.players.some((p) => Object.keys(p.s || {}).length)
  )
    return false;
  const players = legacy.players.map((p, i) => ({
    id: crypto.randomUUID(),
    name: String(p.name || `Player ${i + 1}`).slice(0, 32),
    color: COLORS[i],
  }));
  const g = createGame(players, "physical");
  g.players.forEach((p, i) => {
    for (const [k, , face] of CATEGORIES) {
      const value = legacy.players[i].s?.[k];
      const fixed = { full: 25, small: 30, large: 40, yahtzee: 50 }[k];
      if (
        Number.isInteger(value) &&
        value >= 0 &&
        value <= (face ? face * 5 : fixed || 30) &&
        (!face || value % face === 0) &&
        (!fixed || value === 0 || value === fixed)
      )
        p.scores[k] = value;
    }
    const b = legacy.players[i].b;
    p.bonus = Number.isInteger(b) && b >= 0 && b <= 12 ? b * 100 : 0;
  });
  g.turn =
    Number.isInteger(legacy.turn) &&
    legacy.turn >= 0 &&
    legacy.turn < players.length
      ? legacy.turn
      : 0;
  if (g.players.every((p) => filled(p) === 13)) {
    g.status = "finished";
    g.finishedAt = new Date().toISOString();
    data.games.push(summary(g));
  }
  data.profiles = players;
  data.selected = players[0].id;
  data.game = g;
  return true;
}
