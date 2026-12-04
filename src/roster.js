import { COLORS } from "./engine.js";
export function restoreLocalPlayers(profiles, games, ownerId) {
  const known = new Set(profiles.map((p) => p.id));
  for (const game of games) {
    if (game.source !== "local") continue;
    for (const player of game.players) {
      if (player.id === ownerId || known.has(player.id)) continue;
      profiles.push({
        id: player.id,
        name: player.name,
        color: COLORS[profiles.length % COLORS.length],
      });
      known.add(player.id);
    }
  }
}
