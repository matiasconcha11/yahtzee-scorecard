export const roomTag = (room) => `"${room.game.id}:${room.version}"`;

export function isKeepUpdate(previous, next) {
  if (
    previous.code !== next.code ||
    previous.host !== next.host ||
    previous.game.status !== "playing" ||
    next.game.status !== "playing"
  )
    return false;
  const { held: before, ...a } = previous.game;
  const { held: after, ...b } = next.game;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function roomPollDelay({
  room,
  userId,
  page,
  failures = 0,
  random = Math.random,
}) {
  if (failures)
    return (
      Math.min(15000, 800 * 2 ** Math.min(failures, 5)) * (0.9 + random() * 0.2)
    );
  if (page !== "play") return 5000;
  if (room.game.status === "lobby") return 1000;
  if (room.game.status !== "playing") return 3000;
  return room.game.players[room.game.turn].id === userId ? 2500 : 800;
}
