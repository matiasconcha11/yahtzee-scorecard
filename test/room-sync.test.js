import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, applyAction } from "../src/engine.js";
import { roomTag, isKeepUpdate, roomPollDelay } from "../src/room-sync.js";

test("only keep changes patch the board; rolls and turns require a full update", () => {
  let g = createGame(
    [
      { id: "a", name: "Ada" },
      { id: "b", name: "Ben" },
    ],
    "virtual",
  );
  g = applyAction(g, { type: "roll" }, { allowUndo: false });
  const r = { code: "ABCDEFGH", host: "a", version: 1, game: g };
  const kept = {
    ...r,
    version: 2,
    game: applyAction(g, { type: "hold", index: 0 }, { allowUndo: false }),
  };
  assert.equal(isKeepUpdate(r, kept), true);
  assert.notEqual(roomTag(r), roomTag(kept));
  for (const action of [{ type: "roll" }, { type: "score", key: "chance" }])
    assert.equal(
      isKeepUpdate(r, {
        ...r,
        game: applyAction(g, action, { allowUndo: false }),
      }),
      false,
    );
  assert.notEqual(
    roomTag(r),
    roomTag({ ...r, game: { ...g, id: crypto.randomUUID() } }),
  );
});

test("polling stays fast for spectators and backs off for owners, inactive pages and outages", () => {
  const room = { game: createGame([{ id: "a", name: "Ada" }], "virtual") };
  const args = { room, userId: "b", page: "play", random: () => 0.5 };
  assert.equal(roomPollDelay(args), 800);
  assert.equal(roomPollDelay({ ...args, userId: "a" }), 2500);
  assert.equal(roomPollDelay({ ...args, page: "history" }), 5000);
  assert.equal(roomPollDelay({ ...args, failures: 1 }), 1600);
  assert.equal(roomPollDelay({ ...args, failures: 99 }), 15000);
  assert.equal(
    roomPollDelay({ ...args, room: { game: { status: "finished" } } }),
    3000,
  );
});
