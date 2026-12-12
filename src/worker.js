import assets from "./assets.generated.js";
import {
  createGame,
  applyAction,
  summary,
  COLORS,
  CATEGORIES,
  total,
} from "./engine.js";
import { roomTag } from "./room-sync.js";
const json = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
function check(test, message, status = 400) {
  if (!test) throw Object.assign(Error(message), { status });
}
function name(value) {
  check(
    typeof value === "string" &&
      value.trim().length >= 1 &&
      value.trim().length <= 32,
    "Use a name between 1 and 32 characters.",
  );
  return value.trim();
}
function identity(request, env) {
  const url = new URL(request.url);
  return (
    request.headers.get("oai-authenticated-user-id") ||
    (env.LOCAL_DEV === "true" &&
    ["127.0.0.1", "localhost"].includes(url.hostname)
      ? request.headers.get("x-local-user")
      : null)
  );
}
async function profile(db, id) {
  return db
    .prepare("SELECT id,name,color FROM profiles WHERE id=?")
    .bind(id)
    .first();
}
async function room(db, code) {
  const r = await db
    .prepare("SELECT code,host,state,version FROM rooms WHERE code=?")
    .bind(code)
    .first();
  check(r, "Room not found. Check the invite code.", 404);
  const state = JSON.parse(r.state);
  state.history = [];
  return { ...r, state };
}
async function saveRoom(db, r, state) {
  const result = await db
    .prepare(
      "UPDATE rooms SET state=?,version=version+1,updated_at=? WHERE code=? AND version=?",
    )
    .bind(JSON.stringify(state), new Date().toISOString(), r.code, r.version)
    .run();
  check(
    result.meta.changes === 1,
    "Someone else just moved. Your table has refreshed; try again.",
    409,
  );
  if (state.status === "finished") await recordRoom(db, state);
  return { code: r.code, host: r.host, version: r.version + 1, game: state };
}
async function recordRoom(db, g) {
  const value = summary({ ...g, source: "room" });
  await db
    .prepare(
      "INSERT OR IGNORE INTO games (id,payload,finished_at) VALUES (?,?,?)",
    )
    .bind(g.id, JSON.stringify(value), g.finishedAt)
    .run();
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url),
      path = url.pathname;
    try {
      if (!path.startsWith("/api/")) {
        const asset =
          assets[path] || (path.startsWith("/room/") ? assets["/"] : null);
        if (!asset) return new Response("Not found", { status: 404 });
        return new Response(asset[0], {
          headers: {
            "Content-Type": asset[1] + "; charset=utf-8",
            "Cache-Control": "no-cache",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "same-origin",
            "Content-Security-Policy":
              "default-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; script-src 'self'" +
              (path === "/classic" ? " 'unsafe-inline'" : ""),
          },
        });
      }
      check(env.DB, "The game service is not configured yet.", 503);
      const id = identity(request, env);
      if (path === "/api/me" && request.method === "GET")
        return json({
          authenticated: !!id,
          profile: id ? await profile(env.DB, id) : null,
        });
      check(id, "Sign in to keep a profile and join online rooms.", 401);
      const roomRead = path.match(/^\/api\/rooms\/([A-Z2-9]{8})$/);
      if (roomRead && request.method === "GET") {
        const r = await room(env.DB, roomRead[1]),
          g = r.state;
        check(
          g.players.some((p) => p.id === id),
          "Join this room to see the table.",
          403,
        );
        const value = {
          code: r.code,
          host: r.host,
          version: r.version,
          game: g,
        };
        if (g.status === "finished") await recordRoom(env.DB, g);
        const etag = roomTag(value);
        if (request.headers.get("If-None-Match") === etag)
          return new Response(null, {
            status: 304,
            headers: { ETag: etag, "Cache-Control": "private, no-store" },
          });
        const response = json(value);
        response.headers.set("ETag", etag);
        return response;
      }
      if (request.method !== "GET") {
        check(
          request.headers.get("Origin") === url.origin,
          "Refresh the page before trying again.",
          403,
        );
        check(
          request.headers.get("Content-Type")?.includes("application/json"),
          "Send JSON.",
          415,
        );
        check(
          Number(request.headers.get("Content-Length") || 0) <= 100000,
          "Request too large.",
          413,
        );
      }
      let body = {};
      if (request.method !== "GET") {
        const text = await request.text();
        check(text.length <= 100000, "Request too large.", 413);
        try {
          body = JSON.parse(text);
        } catch {
          check(false, "Invalid request.");
        }
      }
      if (path === "/api/profile" && request.method === "PUT") {
        const n = name(body.name),
          color = COLORS.includes(body.color) ? body.color : COLORS[0];
        await env.DB.prepare(
          "INSERT INTO profiles(id,name,color,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color",
        )
          .bind(id, n, color, new Date().toISOString())
          .run();
        return json({ profile: await profile(env.DB, id) });
      }
      const me = await profile(env.DB, id);
      check(me, "Create your player profile first.", 428);
      if (path === "/api/history" && request.method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT payload FROM games WHERE (json_extract(payload,'$.source')='room' AND EXISTS (SELECT 1 FROM json_each(games.payload,'$.players') WHERE json_extract(value,'$.id')=?)) OR (json_extract(payload,'$.source')='local' AND (json_extract(payload,'$.owner')=? OR substr(games.id,1,length(?))=?)) ORDER BY finished_at DESC LIMIT 1000",
        )
          .bind(id, id, `local:${id}:`, `local:${id}:`)
          .all();
        return json({ games: rows.results.map((r) => JSON.parse(r.payload)) });
      }
      if (path === "/api/history" && request.method === "POST") {
        const g = body.game;
        check(
          g &&
            typeof g.id === "string" &&
            g.id.length <= 100 &&
            ["physical", "virtual"].includes(g.mode) &&
            Array.isArray(g.players) &&
            g.players.length >= 1 &&
            g.players.length <= 8,
          "Invalid game.",
        );
        check(
          g.players.some((p) => p.id === id),
          "This game does not belong to you.",
          403,
        );
        for (const p of g.players) {
          check(
            typeof p.id === "string" && p.id.length <= 150,
            "Invalid player.",
          );
          name(p.name);
          check(
            p.scores && Object.keys(p.scores).length === 13,
            "Finish every scorecard first.",
          );
          for (const [key, , face] of CATEGORIES) {
            const v = p.scores[key],
              fixed = { full: 25, small: 30, large: 40, yahtzee: 50 }[key];
            check(
              Number.isInteger(v) &&
                v >= 0 &&
                v <= (fixed || 30) &&
                (!face || (v <= face * 5 && v % face === 0)) &&
                (!fixed || v === 0 || v === fixed),
              "Invalid category score.",
            );
          }
          check(
            Number.isInteger(p.bonus) &&
              p.bonus >= 0 &&
              p.bonus <= 1200 &&
              p.bonus % 100 === 0 &&
              (!p.bonus || p.scores.yahtzee === 50),
            "Invalid bonus.",
          );
          p.total = total(p);
        }
        const data = {
          id: `local:${id}:${g.id}`,
          mode: g.mode,
          source: "local",
          owner: id,
          players: g.players,
          startedAt: new Date(g.startedAt).toISOString(),
          finishedAt: new Date(g.finishedAt).toISOString(),
        };
        await env.DB.prepare(
          "INSERT OR IGNORE INTO games(id,payload,finished_at) VALUES(?,?,?)",
        )
          .bind(data.id, JSON.stringify(data), data.finishedAt)
          .run();
        return json({ saved: true });
      }
      if (path === "/api/rooms" && request.method === "POST") {
        const recent = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM rooms WHERE host=? AND updated_at>?",
        )
          .bind(id, new Date(Date.now() - 3600000).toISOString())
          .first();
        check(
          recent.n < 20,
          "You have created a lot of rooms. Try one of your existing invites or come back later.",
          429,
        );
        const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
          bytes = crypto.getRandomValues(new Uint8Array(8));
        const code = Array.from(
          bytes,
          (b) => alphabet[b % alphabet.length],
        ).join("");
        const g = createGame([me], body.mode, "lobby");
        await env.DB.prepare(
          "INSERT INTO rooms(code,host,state,updated_at) VALUES(?,?,?,?)",
        )
          .bind(code, id, JSON.stringify(g), new Date().toISOString())
          .run();
        return json({ code, host: id, version: 0, game: g }, 201);
      }
      const match = path.match(
        /^\/api\/rooms\/([A-Z2-9]{8})(?:\/(join|action|start|rematch|leave|remove))?$/,
      );
      if (match) {
        const r = await room(env.DB, match[1]),
          action = match[2],
          g = r.state;
        check(request.method === "POST" && action, "Route not found.", 404);
        if (action === "join") {
          if (g.players.some((p) => p.id === id))
            return json({
              code: r.code,
              host: r.host,
              version: r.version,
              game: g,
            });
          check(
            g.status === "lobby",
            "This game has already started. Ask the host for a new room.",
          );
          check(g.players.length < 8, "This table is full.");
          g.players.push({ id, name: me.name, scores: {}, bonus: 0 });
          return json(await saveRoom(env.DB, r, g));
        }
        check(
          g.players.some((p) => p.id === id),
          "You are not a player at this table.",
          403,
        );
        check(
          body.version === r.version,
          "The table changed. Refresh and try again.",
          409,
        );
        if (action === "leave" || action === "remove") {
          check(
            g.status === "lobby",
            "Seats can only change before the game starts.",
          );
          if (action === "remove") {
            check(r.host === id, "Only the host can remove a player.", 403);
            check(
              body.playerId !== r.host &&
                g.players.some((p) => p.id === body.playerId),
              "Choose another player at this table.",
            );
            g.players = g.players.filter((p) => p.id !== body.playerId);
          } else if (r.host === id) g.status = "closed";
          else g.players = g.players.filter((p) => p.id !== id);
          return json(await saveRoom(env.DB, r, g));
        }
        if (action === "start") {
          check(r.host === id, "Only the host can start the game.", 403);
          check(
            g.status === "lobby" && g.players.length >= 2,
            "Invite at least one other player first.",
          );
          g.status = "playing";
          g.startedAt = new Date().toISOString();
          return json(await saveRoom(env.DB, r, g));
        }
        if (action === "rematch") {
          check(
            r.host === id && g.status === "finished",
            "The host can start a rematch after this game finishes.",
            403,
          );
          await recordRoom(env.DB, g);
          return json(await saveRoom(env.DB, r, createGame(g.players, g.mode)));
        }
        check(
          g.status === "playing" && g.players[g.turn].id === id,
          "Wait for your turn.",
          403,
        );
        check(
          ["roll", "hold", "keep", "score"].includes(body.action?.type),
          "That move is not available in online games.",
        );
        return json(
          await saveRoom(
            env.DB,
            r,
            applyAction(g, body.action, { allowUndo: false }),
          ),
        );
      }
      return json({ error: "Not found" }, 404);
    } catch (error) {
      if (!error.status && !(error instanceof RangeError))
        console.error(error.message);
      return json(
        {
          error:
            error.status ||
            (error.message && !/SQL|D1|database/i.test(error.message))
              ? error.message
              : "The table could not be saved. Please try again.",
        },
        error.status || 400,
      );
    }
  },
};
