import {
  CATEGORIES,
  COLORS,
  createGame,
  applyAction,
  copy,
  upper,
  total,
  filled,
  options,
  jokerInfo,
  summary,
  stats,
  insights,
} from "./engine.js";
import { fixtureData } from "./fixtures.js";
import { migrateLegacy } from "./legacy.js";
import { restoreLocalPlayers } from "./roster.js";
import { accountPanel } from "./account-ui.js";
import { startDiceRoll, settleDice, newRoomRoll } from "./dice-animation.js";
import { scorecard, PLAYER_COLORS, dieIcon } from "./scoreboard.js";
import { roomTag, isKeepUpdate, roomPollDelay } from "./room-sync.js";
const boardMedia = matchMedia("(min-width:1040px)");
boardMedia.addEventListener("change", () => render());
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const uid = () => crypto.randomUUID();
document.documentElement.dataset.theme = read("yahtzee-theme", "light");
let storageWarning = false;
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
let data = read("yahtzee-club-v1", {
  profiles: [],
  selected: null,
  game: null,
  games: [],
  pending: [],
});
if (!Array.isArray(data.profiles) || !Array.isArray(data.games))
  data = { profiles: [], selected: null, game: null, games: [], pending: [] };
data.pending ??= [];
data.games = data.games.filter((g) => g.source !== "room");
if (!data.profiles.length) {
  const p = { id: uid(), name: "You", color: COLORS[0] };
  data.profiles.push(p);
  data.selected = p.id;
}
let user = null,
  authenticated = false,
  authProvider = "chatgpt",
  backendReady = true,
  sessionReady = false,
  sessionBoot,
  accountCallback = null,
  cloudGames = [],
  room = null,
  page = location.hash.slice(1) || "home",
  busy = false,
  polling = false,
  pollTimer,
  pollFailures = 0,
  holdQueue = [],
  holdFlight = null,
  diceAnimation = null,
  connection = "",
  noticeTimer,
  filter = "all",
  statsMode = "all",
  selectedColor = COLORS[0],
  profileCallback = null;
const fixtureName = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? new URLSearchParams(location.search).get("fixture")
  : null;
const fixture = fixtureName ? fixtureData(fixtureName) : null;
if (fixture) {
  data = fixture;
}
const migrated = !fixture && migrateLegacy(read("yahtzee-v2", null), data);
save();
function save() {
  if (fixture) return;
  try {
    localStorage.setItem("yahtzee-club-v1", JSON.stringify(data));
  } catch {
    if (!storageWarning) {
      storageWarning = true;
      notify(
        "This browser could not save your game. Export your results before closing.",
      );
    }
  }
}
function me() {
  return (
    user ||
    data.profiles.find((p) => p.id === data.selected) ||
    data.profiles[0]
  );
}
function game() {
  const g = room?.game || data.game;
  if (!room || !holdQueue.length) return g;
  const held = [...g.held];
  for (const choice of holdQueue)
    if (sameRoll(g, choice)) held[choice.index] = choice.held;
  return { ...g, held };
}
function sameRoll(g, choice) {
  return (
    g?.id === choice.gameId &&
    g.turn === choice.turn &&
    g.rolls === choice.rolls &&
    g.lastRoll?.id === choice.rollId &&
    g.status === "playing"
  );
}
function games() {
  const merged = new Map();
  for (const g of [...data.games, ...cloudGames]) {
    const key = g.id.startsWith("local:")
      ? g.id.split(":").slice(2).join(":")
      : g.id;
    merged.set(key, g);
  }
  return [...merged.values()].sort((a, b) =>
    b.finishedAt.localeCompare(a.finishedAt),
  );
}
function notify(text) {
  $("#notice").textContent = text;
  $("#notice").classList.add("visible");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(
    () => $("#notice").classList.remove("visible"),
    4500,
  );
}
async function api(path, method = "GET", body, extraHeaders = {}) {
  const r = await fetch("/api" + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    cache: "no-store",
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 304) return null;
  const result = await r.json();
  if (!r.ok)
    throw Object.assign(
      Error(
        (typeof result.error === "string"
          ? result.error
          : result.error?.message) ||
          result.message ||
          "The table could not be reached.",
      ),
      { status: r.status },
    );
  return result;
}
function go(next) {
  diceAnimation?.cancel();
  diceAnimation = null;
  page = next;
  location.hash = next;
  render();
  schedulePoll();
  window.scrollTo({ top: 0, behavior: "instant" });
}
function avatar(p, size = "") {
  return `<span class="avatar ${size}" style="--color:${esc(COLORS.includes(p.color) ? p.color : COLORS[0])}">${esc(p.name?.slice(0, 1).toUpperCase() || "?")}</span>`;
}
const pipSlots = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
function die(n, attrs = "") {
  return `<button ${attrs.includes("class=") ? "" : 'class="die"'} ${attrs}>${dieIcon(n)}</button>`;
}

function closeDialog() {
  const d = $("#dialog");
  d.close();
  d.innerHTML = "";
  profileCallback = null;
  accountCallback = null;
}
function dialog(html) {
  const d = $("#dialog");
  d.innerHTML = `<button class="close" data-action="close" aria-label="Close dialog">×</button>${html}`;
  if (!d.open) d.showModal();
  requestAnimationFrame(() =>
    d
      .querySelector("input:not([disabled]),select,button:not(.close),a")
      ?.focus(),
  );
}
function date(value) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
function modeLabel(g) {
  return `${g.source === "room" ? "Online · " : ""}${g.mode === "virtual" ? "Virtual dice" : "Real dice"}`;
}
function resultLabel(g, id = me().id) {
  const p = g.players.find((p) => p.id === id);
  if (!p) return "Table result";
  if (g.players.length === 1) return "Solo session";
  const top = Math.max(...g.players.map((p) => p.total));
  return p.total === top
    ? g.players.filter((p) => p.total === top).length > 1
      ? "Draw"
      : "Won"
    : "Played";
}
function matchRows(list) {
  return list
    .map(
      (g) =>
        `<div class="match"><button data-action="detail" data-id="${esc(g.id)}"><strong>${esc(g.players.map((p) => p.name).join(" · "))}</strong><small>${date(g.finishedAt)} · ${modeLabel(g)}</small></button><div style="text-align:right"><span class="result">${resultLabel(g)}</span><small>${g.players.map((p) => p.total).join(" : ")}</small></div></div>`,
    )
    .join("");
}
function home() {
  const list = games().slice(0, 3);
  return `<section class="welcome"><div class="welcome-dice" aria-hidden="true">${dieIcon(5)}${dieIcon(3)}</div><div><h1>Roll with it.</h1><p>Good friends. Questionable luck.</p></div></section>
 ${data.game?.status === "playing" ? `<div class="resume-strip"><span>We saved your seat! <strong>${esc(data.game.players.map((p) => p.name).join(" · "))}</strong></span><button class="btn primary" data-action="resume">Resume game</button></div>` : ""}
 <div class="section-title"><h2>How are we playing?</h2><small>1–8 players</small></div><section class="modes">
 <article class="mode physical-mode" style="--color:#d63c2f"><div class="mode-picture" aria-hidden="true">${dieIcon(6)}${dieIcon(2)}</div><h3>Bring your own dice</h3><p>You roll the real ones. We’ll do the adding up.</p><button class="btn primary" data-action="setup" data-mode="physical">Set the table</button></article>
 <article class="mode virtual-mode" style="--color:#2f6fdb"><div class="mode-picture" aria-hidden="true">${dieIcon(5)}${dieIcon(4)}</div><h3>Roll here</h3><p>Five dice. Three tries. Absolutely no blaming the app.</p><button class="btn primary" data-action="setup" data-mode="virtual">Let’s roll</button></article>
 <article class="mode online-mode" style="--color:#8a4fd1"><div class="mode-picture friends-picture" aria-hidden="true"><span>☺</span><span>☺</span><span>☺</span></div><h3>Play with friends</h3><p>Same game, different sofas. Send a code and you’re in.</p><button class="btn primary" data-action="online">Create a room</button></article></section>
 <div class="lower-grid"><section class="box join-box"><h2>Got a room code?</h2><form id="join-form" class="join-inline"><label class="screen-reader" for="room-code">Room code</label><input id="room-code" name="code" placeholder="ROOM CODE" minlength="8" maxlength="8" required autocomplete="off" autocapitalize="characters"><button class="btn" type="submit">Join room</button></form><small>Online games use your player profile.</small></section><section class="box"><div class="section-title" style="margin-top:0"><h2>Last time we played</h2><button class="text-btn" data-action="nav" data-page="history">All history</button></div>${list.length ? matchRows(list) : '<p class="muted empty-history">No scores to settle. Yet.</p>'}</section></div>`;
}
function setup(mode = "physical", online = false) {
  if (online && !user) {
    if (authProvider === "neon" && !authenticated)
      return openAccount("sign-up", () => setup(mode, true));
    openProfile(() => setup(mode, true));
    return;
  }
  const roster = data.game?.players || [me(), { name: "Player 2" }];
  dialog(
    `<h2>${online ? "Create your room" : "Set the table"}</h2><p>${online ? "Choose your dice. Then invite your people." : "A solo practice round or a full house? Make it yours."}</p><form id="setup-form"><input type="hidden" name="online" value="${online}"><label>Dice<select name="mode"><option value="physical" ${mode === "physical" ? "selected" : ""}>Real dice · enter your scores</option><option value="virtual" ${mode === "virtual" ? "selected" : ""}>Virtual dice · roll on screen</option></select></label>${online ? '<p class="small">Everyone joins on their own device. The host starts when the table is ready. Sign-in keeps your seat safe if you reconnect.</p>' : `<label>Players<select name="count" id="player-count">${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${i === Math.max(0, roster.length - 1) ? "selected" : ""}>${i + 1}${i === 0 ? " · solo practice" : ""}</option>`).join("")}</select></label><div id="player-fields"></div><datalist id="known-players">${data.profiles.map((p) => `<option value="${esc(p.name)}">`).join("")}</datalist>${data.game?.status === "playing" ? '<p class="small">Starting a new table will replace your current unfinished local game.</p>' : ""}`}<div class="error" role="alert"></div><div class="dialog-actions"><button class="btn" type="button" data-action="close">Cancel</button><button class="btn primary" type="submit">${online ? "Create room" : "Start playing"}</button></div></form>`,
  );
  if (!online) playerFields(roster.length, roster);
}
function playerFields(count, roster = []) {
  const existing = Array.from(
    document.querySelectorAll('[name^="player-"]'),
  ).map((e) => ({ name: e.value }));
  $("#player-fields").innerHTML = Array.from(
    { length: count },
    (_, i) =>
      `<div class="player-input"><span class="avatar" style="--color:${COLORS[i]}">${i + 1}</span><label class="screen-reader" for="player-${i}">Player ${i + 1} name</label><input id="player-${i}" name="player-${i}" list="known-players" maxlength="32" required value="${esc(i === 0 ? me().name : existing[i]?.name || roster[i]?.name || `Player ${i + 1}`)}" ${i === 0 && user ? "readonly" : ""}></div>`,
  ).join("");
}
function openAccount(mode = "sign-in", callback) {
  if (callback) accountCallback = callback;
  if (!backendReady) {
    dialog(
      "<h2>Online play is getting ready.</h2><p>You can play with real or virtual dice on this device in the meantime.</p>",
    );
    return;
  }
  dialog(accountPanel(mode, me().name));
}
function openProfile(callback) {
  profileCallback = callback;
  const p = me();
  selectedColor = p.color || COLORS[0];
  dialog(
    `<h2>Who’s rolling?</h2><p>${user ? "Your profile and finished games follow you across devices." : "Choose a name to play on this device. Sign in to save across devices and play in rooms."}</p><form id="profile-form"><label>Your player name<input name="name" required maxlength="32" value="${esc(p.name === "You" ? "" : p.name)}" placeholder="What should we call you?" autocomplete="nickname"></label><label>Your color</label><div class="swatches">${COLORS.map((c) => `<button class="swatch ${c === selectedColor ? "selected" : ""}" style="--color:${c}" data-action="color" data-color="${c}" type="button" aria-label="Choose ${c}" aria-pressed="${c === selectedColor}"></button>`).join("")}</div><div class="error" role="alert"></div><button class="btn primary full" type="submit">${authenticated ? "Save profile" : "Save on this device"}</button></form>${!authenticated ? `<div class="rule-note"><p>Your local scores stay here. A profile adds cloud history and rooms.</p>${authProvider === "neon" ? '<div class="flex wrap"><button class="btn" data-action="account" data-mode="sign-in">Sign in</button><button class="btn primary" data-action="account" data-mode="sign-up">Create account</button></div>' : `<a class="btn full" href="/signin-with-chatgpt?return_to=${encodeURIComponent(location.pathname + location.search)}" target="_top">Sign in with ChatGPT</a>`}</div>` : `<div class="rule-note"><button class="text-btn" data-action="export" data-format="json">Download all your results</button><br><br>${authProvider === "neon" ? '<button class="text-btn" data-action="account-signout">Sign out</button>' : '<a href="/signout-with-chatgpt?return_to=%2F" target="_top">Sign out</a>'}</div>`}`,
  );
  profileCallback = callback;
}
function play() {
  const g = game();
  if (!g)
    return `<div class="empty"><strong>No game on the table yet.</strong><p>Pick your dice and start a round.</p><button class="btn primary" data-action="nav" data-page="home">Find your table</button></div>`;
  if (g.status === "lobby") return lobby();
  if (g.status === "closed")
    return '<div class="empty"><strong>This room has closed.</strong><p>There’s always another table waiting.</p><button class="btn primary" data-action="nav" data-page="home">Back to the clubhouse</button></div>';
  const p = g.players[g.turn],
    canPlay = !room || p.id === user?.id,
    finished = g.status === "finished",
    values = options(g),
    round = Math.min(13, Math.min(...g.players.map(filled)) + 1);
  const best = Math.max(...g.players.map(total)),
    winners = g.players.filter((p) => total(p) === best);
  return `<div class="page-top game-top"><div><div class="eyebrow">${room ? `Room ${room.code}` : "Your table"} · ${g.mode === "virtual" ? "Virtual dice" : "Real dice"}</div><h1>${finished ? "That was a good round." : `${esc(p.name)}’s turn`}</h1><p>${finished ? "Keep the rivalry going. There’s always another round." : `Round ${round} of 13`}</p></div><div class="flex wrap"><button class="btn small" data-action="setup" data-mode="${g.mode}">New game</button>${room ? '<button class="btn small" data-action="invite">Copy invite</button>' : ""}<button class="btn small quiet" data-action="rules">How to play</button>${!room && !finished ? `<button class="btn small quiet" data-action="undo" ${!g.history.length ? "disabled" : ""}>Undo score</button>` : ""}</div></div>
  ${finished ? `<div class="winner flex between wrap"><div><div class="eyebrow" style="margin-bottom:8px">${g.players.length === 1 ? "Practice makes progress" : winners.length > 1 ? "Too close to call" : "The table has a winner"}</div><h2>${esc(winners.map((p) => p.name).join(" & "))} · ${best} points</h2><p class="muted" style="margin-bottom:0">${winners.length > 1 ? "A shared victory. Settle it in the rematch?" : "Good rolls, bold choices, one for the history books."}</p></div><div class="flex wrap"><button class="btn" data-action="export-game">Export result</button>${!room || room.host === user?.id ? '<button class="btn primary" data-action="rematch">Play a rematch</button>' : "<small>Waiting for the host’s rematch.</small>"}</div></div>` : ""}
  <div class="game-layout ${g.mode}">${scorecard(g, { wide: boardMedia.matches, canPlay })}
  <aside class="turn-card ${g.mode === "physical" ? "physical-note" : ""}"><div class="eyebrow" style="margin-bottom:8px">${finished ? "In the books" : canPlay ? "The floor is yours" : "Across the table"}</div><h2>${esc(finished ? "Nice playing." : p.name)}</h2><small>${finished ? "Your result is saved in history." : canPlay ? "Take a breath. Trust the dice." : "Waiting for their next move…"}</small>
  ${g.mode === "virtual" && !finished ? `<div class="dice-tray" id="dice-tray" aria-busy="${holdQueue.length > 0}">${g.dice.map((n, i) => die(n, `class="die ${g.held[i] ? "held" : ""}" data-action="hold" data-index="${i}" aria-label="Die ${i + 1}: ${g.rolls ? n : "not rolled"}${g.held[i] ? ", kept" : ""}" aria-pressed="${g.held[i]}" ${!canPlay || !g.rolls ? "disabled" : ""}`)).join("")}</div><div class="roll-count" aria-label="${g.rolls} of 3 rolls used">${[1, 2, 3].map((i) => `<i class="${g.rolls >= i ? "used" : ""}"></i>`).join("")}</div><button class="btn primary full" data-action="roll" ${g.rolls >= 3 || !canPlay ? "disabled" : ""}>${g.rolls === 0 ? "Roll the dice" : g.rolls === 3 ? "Choose a category" : `Roll again · ${3 - g.rolls} left`}</button>${jokerInfo(g, p).repeat ? `<p class="accent small">Another Yahtzee! ${jokerInfo(g, p).bonus ? "+100 bonus. " : ""}${jokerInfo(g, p).force ? "Score the matching upper category." : "Joker scoring is available."}</p>` : ""}` : !finished ? `<div class="dice-tray" aria-hidden="true">${die(5, 'tabindex="-1" disabled')}${die(2, 'tabindex="-1" disabled')}</div>` : '<p class="turn-note">Your scorecard, your rivals, your story. Find this round in your history any time.</p>'}
  ${room ? `<div class="connection error" role="status" ${connection ? "" : "hidden"}>${esc(connection)}</div>` : ""}</aside></div>`;
}
function exitRoom(message) {
  holdQueue = [];
  room = null;
  connection = "";
  history.replaceState(null, "", "/#home");
  go("home");
  if (message) notify(message);
}
function lobby() {
  const g = room.game;
  return `<section class="lobby"><div class="page-top"><div><div class="eyebrow">The night starts here</div><h1>Pull up a chair.</h1><p>${g.mode === "virtual" ? "Virtual dice are ready." : "Bring your own dice."} Share the invite and gather your people.</p></div></div><div class="box"><small>YOUR ROOM CODE</small><div class="lobby-code">${room.code}</div><div class="flex wrap"><button class="btn primary" data-action="invite">Copy invite link</button><button class="btn" data-action="copy-code">Copy code</button></div><div class="seats">${g.players.map((p, i) => `<div class="seat">${avatar({ ...p, color: COLORS[i] })}<div>${esc(p.name)}<small style="display:block">${p.id === room.host ? "Host" : "Ready to play"}${p.id === user?.id ? " · You" : ""}</small></div>${room.host === user?.id && p.id !== user.id ? `<button class="text-btn" style="margin-left:auto" data-action="remove-seat" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)} from room">Remove</button>` : ""}</div>`).join("")}${g.players.length < 8 ? '<div class="seat empty-seat">+ There’s room for more</div>' : ""}</div><div class="flex between wrap"><small>${g.players.length} of 8 seats taken</small>${room.host === user?.id ? `<button class="btn primary" data-action="start-room" ${g.players.length < 2 ? "disabled" : ""}>Start the game</button>` : "<small>The host will start when everyone is here.</small>"}</div><div style="margin-top:20px"><button class="text-btn" data-action="leave-room">${room.host === user?.id ? "Close this room" : "Leave this room"}</button></div><p class="connection ${connection ? "error" : ""}" style="margin:20px 0 0" role="status">${esc(connection || "Everyone’s at the same table.")}</p></div></section>`;
}
function historyPage() {
  const all = games(),
    list = all.filter(
      (g) => filter === "all" || g.mode === filter || g.source === filter,
    );
  return `<div class="page-top"><div><div class="eyebrow">The good rolls, remembered</div><h1>Your playing history</h1><p>The glorious wins. The spectacular disasters.</p></div><div class="flex wrap"><button class="btn" data-action="export" data-format="csv" ${!all.length ? "disabled" : ""}>Export CSV</button><button class="btn quiet" data-action="export" data-format="json" ${!all.length ? "disabled" : ""}>Export JSON</button></div></div><div class="history-filters"><label class="screen-reader" for="history-filter">Filter matches</label><select id="history-filter"><option value="all">All games</option><option value="physical" ${filter === "physical" ? "selected" : ""}>Real dice</option><option value="virtual" ${filter === "virtual" ? "selected" : ""}>Virtual dice</option><option value="room" ${filter === "room" ? "selected" : ""}>Online rooms</option></select><small>${list.length} ${list.length === 1 ? "game" : "games"} · ${user ? "Cloud + this device" : "This device"}</small></div><div class="box">${list.length ? matchRows(list) : '<div class="empty"><span class="empty-icon">◷</span><strong>A clean scorecard. A fresh start.</strong><p>Completed games appear here with scores, player details, and a result you can export.</p><button class="btn primary" data-action="nav" data-page="home">Start your first round</button></div>'}</div>${data.pending.some((g) => g.players.some((p) => p.id === user?.id)) && user ? '<p class="small">Some local results are waiting to sync. <button class="text-btn" data-action="sync">Try sync again</button></p>' : ""}`;
}
function statsPage() {
  const mine = me(),
    matches = games().filter(
      (g) => statsMode === "all" || g.mode === statsMode,
    ),
    s = stats(matches, mine.id),
    insight = insights(matches, mine.id),
    players = data.profiles;
  return `<div class="page-top"><div><div class="eyebrow">The scores don’t lie</div><h1>Bragging rights.</h1><p>${esc(mine.name)}’s highs, habits, and favorite rivalries.</p></div>${!user && players.length > 1 ? `<label>Player<select id="stats-player">${players.map((p) => `<option value="${esc(p.id)}" ${p.id === mine.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>` : '<button class="btn quiet" data-action="profile">Your profile</button>'}</div><div class="stats-grid">${[
    ["Games played", s.played, "Every round counts"],
    ["Personal best", s.best, "A score to chase"],
    ["Average score", s.average, "Your usual good form"],
    ["Outright wins", s.wins, `${s.ties} draws · ${s.streak} current unbeaten`],
  ]
    .map(
      ([n, v, t]) =>
        `<div class="stat"><label>${n}</label><strong>${v}</strong><small>${t}</small></div>`,
    )
    .join(
      "",
    )}</div><div class="lower-grid"><section class="box"><div class="section-title" style="margin-top:0"><h2>Your recent form</h2><small>Last 12 games</small></div>${
    s.scores.length
      ? `<div class="chart" aria-label="Recent scores: ${s.scores.slice(0, 12).reverse().join(", ")}">${s.scores
          .slice(0, 12)
          .reverse()
          .map(
            (v) =>
              `<div class="bar" style="height:${Math.max(2, (v / Math.max(...s.scores, 1)) * 100)}%" title="${v} points"><span>${v}</span></div>`,
          )
          .join(
            "",
          )}</div><p class="small" style="margin:20px 0 0">Oldest on the left · most recent on the right</p>`
      : '<div class="empty"><strong>Your first score sets the benchmark.</strong><p>Finish a game to start spotting your form.</p></div>'
  }</section><section class="box"><h2 style="font-weight:500;font-size:1.35rem">Friendly rivalries</h2>${s.rivals.length ? s.rivals.map((r, i) => `<button class="rival rival-button" data-action="rival" data-id="${esc(r.id)}">${avatar({ ...r, color: COLORS[(i + 1) % 8] })}<div class="grow"><strong>${esc(r.name)}</strong><small style="display:block">${r.played} games · ${r.margin >= 0 ? "+" : ""}${Math.round(r.margin / r.played)} avg. margin</small></div><div class="record">${r.wins}–${r.losses}–${r.ties}<small>W · L · D</small></div></button>`).join("") : '<div class="empty"><strong>A worthy rival changes everything.</strong><p>Play with a friend to start your head-to-head record.</p></div>'}</section></div><div class="section-title"><h2>Your lucky spots</h2><label class="screen-reader" for="stats-mode">Stats dice mode</label><select id="stats-mode" style="width:170px"><option value="all">All dice modes</option><option value="physical" ${statsMode === "physical" ? "selected" : ""}>Real dice</option><option value="virtual" ${statsMode === "virtual" ? "selected" : ""}>Virtual dice</option></select></div><div class="lower-grid" style="margin-top:0"><section class="box"><div class="section-title" style="margin-top:0"><h2>Category averages</h2><small>Average · best</small></div>${insight.categories.map((c) => `<div class="category-row"><span>${c.name}</span><div class="category-track"><i style="width:${Math.min(100, (c.average / ({ full: 25, small: 30, large: 40, yahtzee: 50 }[c.key] || 30)) * 100)}%"></i></div><strong>${c.average}<small> / ${c.best}</small></strong></div>`).join("")}<p class="small" style="margin:18px 0 0">${insight.upperBonuses} upper bonuses · ${insight.yahtzees} Yahtzees rolled</p></section><section class="box"><h2 style="font-weight:500;font-size:1.35rem">Little milestones. Big feelings.</h2><div class="milestones">${insight.milestones.map((m) => `<div class="milestone ${m.earned ? "earned" : ""}"><span aria-hidden="true">${m.earned ? "✧" : "◇"}</span><strong>${m.name}</strong><small>${m.description}</small><span class="screen-reader">${m.earned ? "Earned" : "Not yet earned"}</span></div>`).join("")}</div></section></div><p class="small">Wins and draws compare the whole table. Rival records compare you directly with each opponent. Solo practice builds your score stats.</p>`;
}
function render() {
  if (diceAnimation?.tray?.isConnected && page === "play") return;
  const p = me();
  const playing = page === "play" && game()?.status === "playing";
  document.documentElement.style.setProperty(
    "--pc",
    playing ? PLAYER_COLORS[game().turn] : "#d63c2f",
  );
  $("#app").innerHTML =
    `${fixture ? `<div class="fixture-banner">Preview scenario: ${esc(fixtureName)} · simulated scores · changes are not saved</div>` : ""}<div class="shell ${page === "play" ? "playing" : ""}"><header class="header"><a class="brand" href="#home"><img src="/icon.svg" alt="">Yahtzee</a><nav class="nav" aria-label="Main navigation">${[
      ["home", "Play"],
      ["play", "Your table"],
      ["history", "History"],
      ["stats", "Your stats"],
    ]
      .map(
        ([key, label]) =>
          `<button data-action="nav" data-page="${key}" class="${page === key ? "active" : ""}" ${page === key ? 'aria-current="page"' : ""}>${label}</button>`,
      )
      .join(
        "",
      )}</nav><button class="theme-button" data-action="theme" aria-label="Switch to ${document.documentElement.dataset.theme === "dark" ? "light" : "dark"} mode">${document.documentElement.dataset.theme === "dark" ? "☀" : "☾"}</button><button class="profile-btn" data-action="profile">${avatar(p)}${esc(p.name === "You" ? "Your profile" : p.name)}</button></header><main>${page === "play" ? play() : page === "history" ? historyPage() : page === "stats" ? statsPage() : home()}</main><footer class="footer"><span>Good dice. Great company. One more round.</span><div class="flex wrap"><button class="text-btn" data-action="rules">The rules</button><a href="/classic">Classic scorecard</a><button class="text-btn" data-action="privacy">Your data</button></div></footer></div>`;
  const table = $(".score-wrap"),
    active = $(".score-table thead .active");
  if (
    table &&
    active &&
    active.getBoundingClientRect().right > table.getBoundingClientRect().right
  )
    table.scrollLeft =
      active.offsetLeft - table.clientWidth + active.offsetWidth + 12;
}
async function sync() {
  if (!user || fixture) return;
  for (const g of data.pending.filter((g) =>
    g.players.some((p) => p.id === user.id),
  )) {
    try {
      await api("/history", "POST", { game: g });
      data.pending = data.pending.filter((x) => x.id !== g.id);
      save();
    } catch (error) {
      notify("Result saved on this device. Cloud sync: " + error.message);
      break;
    }
  }
  try {
    cloudGames = (await api("/history")).games;
    restoreLocalPlayers(data.profiles, cloudGames, user.id);
    save();
    if (page === "history" || page === "stats" || page === "home") render();
  } catch (error) {
    notify("Cloud history is unavailable: " + error.message);
  }
}
function archive(g) {
  if (g.status !== "finished") return;
  if (room) {
    if (user) sync();
    return;
  }
  const record = summary({ ...g, source: room ? "room" : "local" });
  if (!data.games.some((x) => x.id === record.id)) data.games.unshift(record);
  if (
    !room &&
    user &&
    g.players.some((p) => p.id === user.id) &&
    !data.pending.some((x) => x.id === g.id)
  )
    data.pending.push(record);
  save();
  if (user) sync();
}
async function move(action) {
  if (busy) return;
  busy = true;
  if (holdFlight && !(await holdFlight)) {
    busy = false;
    return;
  }
  const rolling = action.type === "roll";
  const indices = rolling
    ? game().held.flatMap((held, i) => (held ? [] : [i]))
    : [];
  const animation = rolling ? startDiceRoll(indices) : null;
  diceAnimation = animation;
  try {
    if (room) {
      room = await api(`/rooms/${room.code}/action`, "POST", {
        version: room.version,
        action,
      });
      connection = "";
    } else {
      data.game = applyAction(data.game, action);
      save();
    }
    await animation?.finish();
    diceAnimation = null;
    archive(game());
    render();
    if (rolling) settleDice(indices);
    if (
      action.type === "score" &&
      innerWidth < 801 &&
      (game().mode === "virtual" || game().players.length > 1)
    )
      window.scrollTo({
        top: 0,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    const focus =
      action.type === "hold"
        ? $(`[data-action="hold"][data-index="${action.index}"]`)
        : action.type === "roll"
          ? $(game().rolls < 3 ? '[data-action="roll"]' : ".score-cell.open")
          : null;
    focus?.focus({ preventScroll: true });
  } catch (error) {
    animation?.cancel();
    diceAnimation = null;
    render();
    notify(error.message);
    busy = false;
    if (room) await poll();
  } finally {
    animation?.cancel();
    if (diceAnimation === animation) diceAnimation = null;
    busy = false;
    schedulePoll(action.type === "score" ? 0 : undefined);
  }
}
function chooseDie(index) {
  if (!room) return move({ type: "hold", index });
  const g = game();
  if (busy || !g.rolls || g.players[g.turn].id !== user?.id) return;
  holdQueue.push({
    index,
    held: !g.held[index],
    gameId: g.id,
    turn: g.turn,
    rolls: g.rolls,
    rollId: g.lastRoll?.id,
  });
  renderKeeps();
  if (!holdFlight) holdFlight = flushHolds();
  return holdFlight;
}
function renderKeeps() {
  if (page !== "play") return;
  const g = game();
  const tray = $("#dice-tray");
  tray?.setAttribute("aria-busy", String(holdQueue.length > 0));
  tray?.querySelectorAll('[data-action="hold"]').forEach((node) => {
    const i = Number(node.dataset.index);
    node.classList.toggle("held", g.held[i]);
    node.setAttribute("aria-pressed", String(g.held[i]));
    node.setAttribute(
      "aria-label",
      `Die ${i + 1}: ${g.dice[i]}${g.held[i] ? ", kept" : ""}`,
    );
  });
  const status = $(".connection");
  if (status && !connection) status.hidden = true;
}
async function flushHolds() {
  const code = room.code;
  try {
    while (holdQueue.length && room?.code === code) {
      const choice = holdQueue[0];
      const batch = holdQueue.slice();
      if (!sameRoll(room.game, choice))
        throw Error("The turn changed. Choose dice again on your next roll.");
      let next;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const held = [...room.game.held];
          for (const pending of batch) held[pending.index] = pending.held;
          next = await api(`/rooms/${code}/action`, "POST", {
            version: room.version,
            action: { type: "keep", held },
          });
          break;
        } catch (error) {
          if (error.status !== 409 || attempt) throw error;
          const latest = await api(`/rooms/${code}`);
          if (room?.code !== code) return false;
          if (latest.version >= room.version) room = latest;
          if (!sameRoll(room.game, choice))
            throw Error(
              "The turn changed. Choose dice again on your next roll.",
            );
        }
      }
      if (room?.code !== code) return false;
      if (next.version >= room.version) room = next;
      if (holdQueue[0] === choice) holdQueue.splice(0, batch.length);
      connection = "";
      renderKeeps();
    }
    return true;
  } catch (error) {
    holdQueue = [];
    if (room?.code === code) {
      try {
        const latest = await api(`/rooms/${code}`);
        if (room?.code === code && latest.version >= room.version)
          room = latest;
      } catch {}
      render();
      notify(error.message);
    }
    return false;
  } finally {
    holdFlight = null;
  }
}
async function poll() {
  if (!room || document.hidden) return;
  if (busy || holdFlight || polling) {
    schedulePoll(250);
    return;
  }
  polling = true;
  const code = room.code;
  try {
    const next = await api(`/rooms/${code}`, "GET", undefined, {
      "If-None-Match": roomTag(room),
    });
    pollFailures = 0;
    if (!next) {
      if (room?.code === code && connection) {
        connection = "";
        const node = $(".connection");
        if (node) node.hidden = true;
      }
      return;
    }
    if (
      busy ||
      holdFlight ||
      !room ||
      room.code !== code ||
      next.version < room.version
    )
      return;
    if (next.game.status === "closed") {
      exitRoom(
        "The host closed this room. Start a fresh table whenever you like.",
      );
      return;
    }
    const changed = next.version !== room.version || connection;
    if (!changed) return;
    const rolling = page === "play" && newRoomRoll(room.game, next.game);
    const keepsOnly = !connection && !diceAnimation && isKeepUpdate(room, next);
    const indices = rolling
      ? next.game.lastRoll.indices.filter((i) => !next.game.held[i])
      : [];
    diceAnimation?.cancel();
    diceAnimation = null;
    room = next;
    connection = "";
    if (changed) {
      if (game().status === "finished") archive(game());
      if (page === "play") {
        if (keepsOnly) renderKeeps();
        else render();
        if (rolling) {
          const animation = startDiceRoll(indices);
          diceAnimation = animation;
          animation.finish().then(() => {
            if (diceAnimation !== animation) return;
            diceAnimation = null;
            render();
            settleDice(indices);
          });
        }
      }
    }
  } catch (error) {
    if (!room || room.code !== code) return;
    if (error.status === 403) {
      exitRoom(
        "Your seat is no longer at this table. You can join another room.",
      );
      return;
    }
    connection = error.message;
    pollFailures++;
    if (page === "play") {
      const node = $(".connection");
      if (node) {
        node.textContent = connection;
        node.hidden = false;
        node.classList.add("error");
      }
    }
  } finally {
    polling = false;
    schedulePoll();
  }
}
function schedulePoll(delay) {
  clearTimeout(pollTimer);
  if (!room || document.hidden) return;
  pollTimer = setTimeout(
    poll,
    delay ??
      roomPollDelay({ room, userId: user?.id, page, failures: pollFailures }),
  );
}
function requireProfile(fn) {
  if (user) return fn();
  if (authProvider === "neon" && !authenticated)
    return openAccount("sign-in", fn);
  openProfile(fn);
}
async function join(code) {
  if (!sessionReady) await sessionBoot;
  if (holdFlight) await holdFlight;
  code = code.trim().toUpperCase();
  if (!/^[A-Z2-9]{8}$/.test(code)) {
    notify("Enter the eight-character room code.");
    return;
  }
  history.replaceState(null, "", `/?room=${code}#${page}`);
  requireProfile(async () => {
    try {
      room = await api(`/rooms/${code}/join`, "POST", {});
      history.replaceState(null, "", `/?room=${code}#play`);
      closeDialog();
      go("play");
    } catch (error) {
      notify(error.message);
    }
  });
}
function scoreDialog(key) {
  const g = game(),
    p = g.players[g.turn],
    [, n, face] = CATEGORIES.find((c) => c[0] === key);
  if (g.mode === "virtual") {
    const value = options(g)[key].value;
    if (!value) {
      dialog(
        `<h2>Scratch ${esc(n)}?</h2><p>This roll scores zero here. The category will be used for the rest of the game.</p><div class="dialog-actions"><button class="btn" data-action="close">Keep looking</button><button class="btn primary" data-action="confirm-score" data-key="${key}">Score zero</button></div>`,
      );
    } else move({ type: "score", key });
    return;
  }
  const fixed = { full: 25, small: 30, large: 40, yahtzee: 50 }[key];
  dialog(
    `<h2>${esc(n)}</h2><p>${esc(p.name)} · ${face ? `How many ${face}s did you roll?` : fixed ? "Score the combination, or scratch this category." : "Enter the total of all five dice."}</p><form id="score-form"><input type="hidden" name="key" value="${key}">${face ? `<div class="number-grid">${[0, 1, 2, 3, 4, 5].map((i) => `<button class="btn" type="submit" name="score" value="${i * face}">${i}<small>${i * face} pts</small></button>`).join("")}</div>` : fixed ? `<div class="number-grid" style="grid-template-columns:1fr 1fr"><button class="btn" type="submit" name="score" value="0">Scratch · 0</button><button class="btn primary" type="submit" name="score" value="${fixed}">+${fixed}</button></div>` : `<label>Points (0–30)<input name="value" inputmode="numeric" type="number" min="0" max="30" step="1" required autofocus></label>`}${p.scores.yahtzee === 50 ? '<label class="check-label"><input name="bonus" type="checkbox">I also rolled another Yahtzee (+100)</label>' : ""}<div class="error" role="alert"></div>${!face && !fixed ? '<div class="dialog-actions"><button class="btn primary" type="submit">Save score</button></div>' : ""}</form>`,
  );
}
function detail(id) {
  const g = games().find((g) => g.id === id);
  if (!g) return;
  dialog(
    `<h2>${resultLabel(g)}</h2><p>${date(g.finishedAt)} · ${modeLabel(g)}</p><div style="overflow:auto"><table class="score-table"><thead><tr><th>Category</th>${g.players.map((p) => `<th>${esc(p.name)}</th>`).join("")}</tr></thead><tbody>${CATEGORIES.map(([k, n]) => `<tr><th>${n}</th>${g.players.map((p) => `<td>${p.scores[k]}</td>`).join("")}</tr>`).join("")}<tr><th>Upper bonus</th>${g.players.map((p) => `<td>${upper(p) >= 63 ? 35 : 0}</td>`).join("")}</tr><tr><th>Yahtzee bonuses</th>${g.players.map((p) => `<td>${p.bonus}</td>`).join("")}</tr><tr class="total"><td>Total</td>${g.players.map((p) => `<td>${p.total}</td>`).join("")}</tr></tbody></table></div><div class="dialog-actions"><button class="btn" data-action="export-detail" data-id="${esc(id)}">Export result</button></div>`,
  );
}
let exportingGame = null;
function exportGame(g) {
  if (!g) return;
  exportingGame = g;
  dialog(
    `<h2>One for the history books.</h2><p>Keep a memory, share the score, or get into the numbers.</p><div class="export-options">${[
      ["png", "A result worth sharing", "Image card · PNG"],
      ["csv", "The numbers, all of them", "Spreadsheet · CSV"],
      ["json", "The whole scorecard", "Complete data · JSON"],
    ]
      .map(
        ([format, title, sub]) =>
          `<button class="btn" data-action="export-choice" data-id="${esc(g.id)}" data-format="${format}"><span>${title}</span><small>${sub}</small></button>`,
      )
      .join("")}</div>`,
  );
}
function rivalDetail(id) {
  const mine = me(),
    list = games().filter(
      (g) =>
        (statsMode === "all" || g.mode === statsMode) &&
        g.players.some((p) => p.id === mine.id) &&
        g.players.some((p) => p.id === id),
    ),
    r = stats(list, mine.id).rivals.find((r) => r.id === id);
  if (!r) return;
  dialog(
    `<h2>${esc(mine.name)} & ${esc(r.name)}</h2><p>Some people bring out your best game.</p><div class="stats-grid" style="grid-template-columns:repeat(3,1fr)">${[
      ["Wins", r.wins],
      ["Losses", r.losses],
      ["Draws", r.ties],
    ]
      .map(
        ([n, v]) =>
          `<div class="stat" style="padding:14px"><label>${n}</label><strong>${v}</strong></div>`,
      )
      .join(
        "",
      )}</div><p class="small">${r.played} games together · ${r.margin >= 0 ? "+" : ""}${Math.round(r.margin / r.played)} points average margin for you</p>${matchRows(list.slice(0, 20))}`,
  );
}
async function downloadCard(g) {
  await Promise.race([
    document.fonts.ready,
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 570 + g.players.length * 94;
  const c = canvas.getContext("2d");
  c.fillStyle = "#edf1f8";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.strokeStyle = "#334139";
  c.lineWidth = 2;
  c.strokeRect(35, 35, 1130, canvas.height - 70);
  c.fillStyle = "#d63c2f";
  c.font = '700 34px "Fredoka", sans-serif';
  c.fillText("Yahtzee", 85, 112);
  c.fillStyle = "#596b80";
  c.font = '20px "Fredoka", sans-serif';
  c.fillText(date(g.finishedAt) + "  ·  " + modeLabel(g), 85, 160);
  const best = Math.max(...g.players.map((p) => p.total)),
    winners = g.players.filter((p) => p.total === best);
  c.fillStyle = "#d63c2f";
  c.font = '18px "Fredoka", sans-serif';
  c.fillText(
    g.players.length === 1
      ? "A LITTLE PRACTICE. A LITTLE MAGIC."
      : winners.length > 1
        ? "A SHARED VICTORY."
        : "ONE FOR THE HISTORY BOOKS.",
    85,
    235,
  );
  c.fillStyle = "#172130";
  c.font = '500 58px "Fredoka", sans-serif';
  c.fillText(
    g.players.length === 1
      ? "A round to remember."
      : winners.length > 1
        ? "Too close to call."
        : "Good company. Great game.",
    85,
    315,
  );
  c.fillStyle = "#596b80";
  c.font = '24px "Fredoka", sans-serif';
  c.fillText(
    `${g.players.length} ${g.players.length === 1 ? "player" : "players"} · 13 rounds · ${best} points to remember`,
    85,
    365,
  );
  [...g.players]
    .sort((a, b) => b.total - a.total)
    .forEach((p, i) => {
      const y = 420 + i * 94;
      c.fillStyle = p.total === best ? "#ffe7e2" : "#ffffff";
      c.beginPath();
      c.roundRect(80, y, 1040, 78, 14);
      c.fill();
      c.fillStyle = p.total === best ? "#d63c2f" : "#172130";
      c.font = '500 28px "Fredoka", sans-serif';
      let n = p.name;
      while (c.measureText(n).width > 760) n = n.slice(0, -2) + "…";
      c.fillText(n, 106, y + 49);
      c.font = '500 36px "Fredoka", sans-serif';
      c.textAlign = "right";
      c.fillText(String(p.total), 1088, y + 51);
      c.textAlign = "left";
    });
  c.fillStyle = "#596b80";
  c.font = '20px "Fredoka", sans-serif';
  c.fillText(
    "Good dice. Great company. One more round.",
    85,
    canvas.height - 65,
  );
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) {
    notify("Could not create the image. Try a CSV or JSON export.");
    return;
  }
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = `yahtzee-result-${g.finishedAt.slice(0, 10)}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function download(list, format) {
  if (!list.length) {
    notify("Finish a game to export your results.");
    return;
  }
  let text, type;
  if (format === "csv") {
    const columns = [
      "game_id",
      "finished_at",
      "dice_mode",
      "source",
      "player",
      "player_id",
      ...CATEGORIES.map((c) => c[0]),
      "upper_bonus",
      "yahtzee_bonus",
      "total",
      "result",
    ];
    const quote = (v) =>
      '"' +
      String(v ?? "")
        .replace(/^[=+@\-\t\r]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    text =
      "\uFEFF" +
      [
        columns,
        ...list.flatMap((g) =>
          g.players.map((p) => [
            g.id,
            g.finishedAt,
            g.mode,
            g.source,
            p.name,
            p.id,
            ...CATEGORIES.map(([k]) => p.scores[k]),
            upper(p) >= 63 ? 35 : 0,
            p.bonus,
            p.total,
            resultLabel(g, p.id),
          ]),
        ),
      ]
        .map((row) => row.map(quote).join(","))
        .join("\r\n");
    type = "text/csv";
  } else {
    text = JSON.stringify(
      {
        format: "yahtzee-club",
        version: 1,
        exportedAt: new Date().toISOString(),
        games: list,
      },
      null,
      2,
    );
    type = "application/json";
  }
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url;
  a.download = `yahtzee-${new Date().toISOString().slice(0, 10)}.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function rules() {
  dialog(
    `<h2>A quick guide to a good round</h2><div class="help"><p>Play 13 rounds. On your turn, roll up to three times, keeping any dice you like between rolls. You can stop early. Choose one open category to score; if nothing fits, scratch a category for zero.</p><h3>The numbers</h3><p>Ones through sixes score the sum of matching dice. Reach 63 points across those six categories to earn 35 extra points.</p><h3>The combinations</h3><p>Three and four of a kind score the sum of all five dice. Full house is three of one number and two of another (25). Small straight is any four consecutive numbers (30); large straight is five (40). Five of a kind is Yahtzee (50). Chance always scores the sum of all dice.</p><h3>Another Yahtzee?</h3><p>If your Yahtzee box has 50, each extra Yahtzee adds 100. Score the matching upper box if it is open; otherwise use an open lower box, with full house and straights earning their fixed scores. If all lower boxes are full, use an open upper box. The joker placement rule also applies after scratching Yahtzee, without the 100-point bonus.</p><p>With real dice, enter the category score and check the extra Yahtzee option when it applies. You handle the roll and joker placement. With virtual dice, the app enforces both automatically.</p><h3>Who wins?</h3><p>The highest total wins. Ties are shared wins. Local tables allow undoing a score while the game is in progress. Online scores are final, and each player controls their own turn.</p></div>`,
  );
}
document.addEventListener("click", async (event) => {
  const b = event.target.closest("[data-action]");
  if (!b || b.disabled) return;
  const action = b.dataset.action;
  if (
    (busy || diceAnimation) &&
    [
      "roll",
      "hold",
      "score",
      "undo",
      "setup",
      "rematch",
      "start-room",
      "account-signout",
      "leave-room",
      "confirm-remove",
    ].includes(action)
  )
    return;
  if (["online", "profile", "account"].includes(action) && !sessionReady)
    await sessionBoot;
  if (action === "account") return openAccount(b.dataset.mode);
  if (action === "account-signout") {
    try {
      await api("/auth/sign-out", "POST", {});
      user = null;
      authenticated = false;
      cloudGames = [];
      accountCallback = null;
      closeDialog();
      exitRoom();
    } catch (error) {
      notify(error.message);
    }
    return;
  }
  if (action === "theme") {
    const theme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("yahtzee-theme", JSON.stringify(theme));
    } catch {}
    render();
    return;
  }
  if (action === "close") return closeDialog();
  if (action === "nav") return go(b.dataset.page);
  if (action === "setup") return setup(b.dataset.mode);
  if (action === "online") return setup("virtual", true);
  if (action === "profile") return openProfile();
  if (action === "rules") return rules();
  if (action === "resume") return go("play");
  if (action === "undo") return move({ type: "undo" });
  if (action === "roll") return move({ type: "roll" });
  if (action === "hold") return chooseDie(Number(b.dataset.index));
  if (action === "score") return scoreDialog(b.dataset.key);
  if (action === "confirm-score") {
    closeDialog();
    return move({ type: "score", key: b.dataset.key });
  }
  if (action === "detail") return detail(b.dataset.id);
  if (action === "rival") return rivalDetail(b.dataset.id);
  if (action === "sync") return sync();
  if (action === "color") {
    selectedColor = b.dataset.color;
    document.querySelectorAll(".swatch").forEach((s) => {
      s.classList.toggle("selected", s === b);
      s.setAttribute("aria-pressed", String(s === b));
    });
    return;
  }
  if (action === "export") return download(games(), b.dataset.format);
  if (action === "export-detail")
    return exportGame(games().find((g) => g.id === b.dataset.id));
  if (action === "export-game")
    return exportGame(summary({ ...game(), source: room ? "room" : "local" }));
  if (action === "export-choice") {
    const g = exportingGame;
    if (g && g.id === b.dataset.id)
      return b.dataset.format === "png"
        ? downloadCard(g)
        : download([g], b.dataset.format);
  }
  if (action === "privacy")
    return dialog(
      '<h2>Your game. Your data.</h2><p>Without signing in, your profiles, unfinished game, and results stay in this browser. Clearing browser storage removes them. Export your history to keep a copy.</p><p>When you sign in, your player name, color, and finished games are stored for your profile. Room participants can see the room’s player names, rolls, and scorecards. Your history is available only to you and the players in those games.</p><p>Local games made before sign-in remain on this device. New games played with your signed-in profile sync when they finish. Room games are saved for every player.</p><button class="btn" data-action="export" data-format="json">Download your results</button>',
    );
  if (action === "invite" || action === "copy-code") {
    const text =
      action === "copy-code"
        ? room.code
        : `${location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(text);
      notify(
        action === "copy-code"
          ? "Room code copied."
          : "Invite link copied. Send it to your people.",
      );
    } catch {
      dialog(
        `<h2>Your invitation</h2><p>Copy this and share it with your friends.</p><label>Invitation<input readonly value="${esc(text)}"></label>`,
      );
    }
    return;
  }
  if (action === "remove-seat") {
    const p = room.game.players.find((p) => p.id === b.dataset.id);
    if (p)
      dialog(
        `<h2>Make room at the table?</h2><p>Remove ${esc(p.name)} from this lobby. They can rejoin with the invite if a seat is open.</p><div class="dialog-actions"><button class="btn" data-action="close">Keep their seat</button><button class="btn danger" data-action="confirm-remove" data-id="${esc(p.id)}">Remove player</button></div>`,
      );
    return;
  }
  if (action === "leave-room" || action === "confirm-remove") {
    if (busy) return;
    busy = true;
    try {
      const next = await api(
        `/rooms/${room.code}/${action === "leave-room" ? "leave" : "remove"}`,
        "POST",
        { version: room.version, playerId: b.dataset.id },
      );
      closeDialog();
      if (action === "leave-room") exitRoom();
      else {
        room = next;
        render();
      }
    } catch (error) {
      notify(error.message);
      await poll();
    } finally {
      busy = false;
    }
    return;
  }
  if (action === "start-room" || action === "rematch") {
    if (busy) return;
    busy = true;
    b.disabled = true;
    try {
      if (room) {
        room = await api(
          `/rooms/${room.code}/${action === "rematch" ? "rematch" : "start"}`,
          "POST",
          { version: room.version },
        );
      } else {
        data.game = createGame(game().players, game().mode);
        save();
      }
      render();
    } catch (error) {
      notify(error.message);
      await poll();
      b.disabled = false;
    } finally {
      busy = false;
    }
    return;
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "player-count") playerFields(Number(e.target.value));
  if (e.target.id === "stats-mode") {
    statsMode = e.target.value;
    render();
  }
  if (e.target.id === "history-filter") {
    filter = e.target.value;
    render();
  }
  if (e.target.id === "stats-player") {
    data.selected = e.target.value;
    save();
    render();
  }
});
document.addEventListener("submit", async (e) => {
  const form = e.target;
  if (
    ![
      "profile-form",
      "setup-form",
      "score-form",
      "join-form",
      "account-form",
    ].includes(form.id)
  )
    return;
  e.preventDefault();
  const fd = new FormData(form),
    error = form.querySelector(".error");
  const submit = e.submitter;
  if (form.id === "account-form") {
    if (submit) submit.disabled = true;
    try {
      const mode = fd.get("mode"),
        email = fd.get("email"),
        password = fd.get("password");
      if (mode === "forgot") {
        await api("/auth/request-password-reset", "POST", {
          email,
          redirectTo: location.origin + "/?reset=1",
        });
        closeDialog();
        notify("If that email has an account, a reset link is on its way.");
        return;
      }
      if (mode === "reset") {
        const token = new URLSearchParams(location.search).get("token");
        if (!token) throw Error("Open the reset link from your email.");
        await api("/auth/reset-password", "POST", {
          newPassword: password,
          token,
        });
        history.replaceState(null, "", "/");
        openAccount("sign-in");
        notify("Password updated. Sign in to take your seat.");
        return;
      }
      await api(
        "/auth/" + (mode === "sign-up" ? "sign-up/email" : "sign-in/email"),
        "POST",
        {
          email,
          password,
          ...(mode === "sign-up" ? { name: fd.get("name").trim() } : {}),
          callbackURL: location.origin + location.pathname + location.search,
        },
      );
      const session = await api("/me");
      authenticated = session.authenticated;
      user = session.profile;
      if (!authenticated)
        throw Error("Check your email to verify your account, then sign in.");
      if (!user)
        user = (
          await api("/profile", "PUT", {
            name: session.displayName || fd.get("name") || me().name,
            color: me().color,
          })
        ).profile;
      const next = accountCallback;
      accountCallback = null;
      closeDialog();
      render();
      await sync();
      if (next) await next();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      if (submit) submit.disabled = false;
    }
    return;
  }

  if (form.id === "join-form") return join(fd.get("code"));
  if (form.id === "score-form") {
    const value = Number(
      submit?.name === "score" ? submit.value : fd.get("value"),
    );
    const a = {
      type: "score",
      key: fd.get("key"),
      value,
      bonus: fd.has("bonus"),
    };
    try {
      applyAction(game(), a);
      closeDialog();
      await move(a);
    } catch (err) {
      error.textContent = err.message;
    }
    return;
  }
  if (submit) submit.disabled = true;
  try {
    if (form.id === "profile-form") {
      const n = fd.get("name").trim();
      if (!n) throw Error("Give your player a name.");
      if (authenticated) {
        user = (await api("/profile", "PUT", { name: n, color: selectedColor }))
          .profile;
      } else {
        const p = me();
        p.name = n;
        p.color = selectedColor;
        save();
      }
      const cb = profileCallback;
      closeDialog();
      render();
      if (cb) {
        if (user) cb();
        else
          notify("Your local profile is ready. Sign in to join online rooms.");
      }
      return;
    }
    if (form.id === "setup-form") {
      if (holdFlight) await holdFlight;
      const mode = fd.get("mode");
      if (fd.get("online") === "true") {
        room = await api("/rooms", "POST", { mode });
        history.replaceState(null, "", `/?room=${room.code}#play`);
      } else {
        const count = Number(fd.get("count")),
          names = Array.from({ length: count }, (_, i) =>
            fd.get(`player-${i}`).trim(),
          );
        if (names.some((n) => !n)) throw Error("Give every player a name.");
        if (new Set(names.map((n) => n.toLowerCase())).size !== count)
          throw Error("Use a different name for each player.");
        const players = names.map((n, i) => {
          if (i === 0) {
            const p =
              user ||
              data.profiles.find(
                (p) => p.name.toLowerCase() === n.toLowerCase(),
              ) ||
              me();
            if (!user) {
              p.name = n;
              data.selected = p.id;
            }
            return p;
          }
          let p = data.profiles.find(
            (p) => p.name.toLowerCase() === n.toLowerCase(),
          );
          if (!p) {
            p = { id: uid(), name: n, color: COLORS[i] };
            data.profiles.push(p);
          }
          return p;
        });
        data.game = createGame(players, mode);
        room = null;
        history.replaceState(null, "", "/#play");
        save();
      }
      closeDialog();
      go("play");
    }
  } catch (err) {
    if (error) error.textContent = err.message;
    else notify(err.message);
  } finally {
    if (submit) submit.disabled = false;
  }
});
window.addEventListener("hashchange", () => {
  page = location.hash.slice(1) || "home";
  render();
  schedulePoll(0);
});
window.addEventListener("online", () => {
  sync();
  poll();
});
document.addEventListener("visibilitychange", () => {
  clearTimeout(pollTimer);
  if (!document.hidden) {
    poll();
    if (user) sync();
  }
});
document.addEventListener("keydown", (e) => {
  if (
    (e.metaKey || e.ctrlKey) &&
    e.key === "z" &&
    !$("#dialog").open &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(
      document.activeElement?.tagName,
    ) &&
    page === "play" &&
    !room &&
    data.game?.status === "playing"
  ) {
    e.preventDefault();
    move({ type: "undo" });
  }
});
async function boot() {
  render();
  if (migrated) notify("Your classic scorecard is ready to continue.");
  try {
    const session = await api("/me");
    authProvider = session.authProvider || "chatgpt";
    backendReady = session.backendReady !== false;
    authenticated = session.authenticated;
    user = session.profile;
    sessionReady = true;
    if (user) await sync();
    render();
    const code = new URLSearchParams(location.search).get("room");
    if (
      authProvider === "neon" &&
      new URLSearchParams(location.search).has("token")
    )
      openAccount("reset");
    else if (code) join(code);
    else if (authenticated && !user) openProfile();
  } catch (error) {
    notify("Playing locally. " + error.message);
  } finally {
    sessionReady = true;
  }
}
window.addEventListener("focus", () => poll());
sessionBoot = boot();
