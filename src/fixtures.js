import { CATEGORIES, createGame, summary, COLORS } from "./engine.js";
/** @typedef {{id:string,name:string,color:string}} PlayerProfile */
/** Named, deterministic QA scenarios based on the original scorecard's Player 1–8 roster and scoring rules. */
export function fixtureData(scenario) {
  const profiles = Array.from(
    { length: scenario === "peak" ? 8 : 2 },
    (_, i) => ({
      id: `fixture-${i}`,
      name: `Player ${i + 1}`,
      color: COLORS[i],
    }),
  );
  const games = [];
  const count =
    scenario === "empty"
      ? 0
      : scenario === "peak"
        ? 120
        : scenario === "edge-cases"
          ? 3
          : 8;
  for (let i = 0; i < count; i++) {
    const g = createGame(profiles, i % 2 ? "physical" : "virtual");
    g.id = `fixture-game-${i}`;
    g.status = "finished";
    g.finishedAt = new Date(Date.UTC(2026, 11, 1, 12, i)).toISOString();
    for (const [j, p] of g.players.entries())
      for (const [k, , face] of CATEGORIES)
        p.scores[k] =
          scenario === "edge-cases" && i === 0
            ? 0
            : face
              ? face * (2 + ((i + j) % 3))
              : {
                  three: 18,
                  four: 0,
                  full: 25,
                  small: 30,
                  large: 40,
                  yahtzee: 0,
                  chance: 22,
                }[k];
    games.push(summary(g));
  }
  if (scenario === "edge-cases") {
    profiles[0].name = "Player <1> & “friends”";
    profiles[1].name = "Jugador 🎲 — 名前";
    for (const g of games)
      g.players.forEach((p, i) => (p.name = profiles[i].name));
  }
  const game = scenario === "peak" ? createGame(profiles, "virtual") : null;
  if (game) game.turn = 7;
  return {
    profiles,
    selected: profiles[0].id,
    game,
    games,
    pending: [],
  };
}
