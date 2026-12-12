# Yahtzee Club

[Play online](https://yahtzee-club-matias.unhurriedgiant.chatgpt.site).

A home for game night: real dice at the table, virtual dice on a shared screen, or an online room with friends. One to eight players locally; two to eight in online rooms. The original single-file scorecard is preserved at `/classic` and in `index.html`.

## Playing

- **Real dice:** use your own dice, enter scores, and track turns and bonuses. Undo is available during local games.
- **Virtual dice:** roll up to three times, hold individual dice, and choose a category from calculated score suggestions. Upper bonuses, extra Yahtzees, and joker placement are automatic.
- **Online rooms:** choose real or virtual dice, share an eight-character code or invite link, and start when everyone has joined. Each player controls their own turn. Rolls happen on the server; version checks prevent simultaneous moves from overwriting each other. Scores are final in online rooms. The host can remove lobby players, close an unstarted room, and start a rematch after a finished game. Guests can leave before a game starts.
- **Profiles:** pick a player name and color. Local profiles work without an account. Sign in with ChatGPT to use rooms and save finished games across devices.
- **History:** open complete scorecards, filter by dice mode or online play, and export results as CSV, JSON, or a PNG result card. CSV exports contain one row per player per match, all 13 scores, both bonuses, totals, and outcomes.
- **Stats:** games played, personal best, average, outright wins, draws, recent scores, and head-to-head wins/losses/draws and average margins against each rival, category averages, dice-mode filters, and earned milestones. Local profiles can be selected separately.

Local games save after every move. Games played with a signed-in profile queue a cloud upload when completed; failed uploads remain on the device and can be retried from History. Room results are saved for every participant. Cloud history currently returns the latest 1,000 matches; device history is limited by browser storage.

Existing `yahtzee-v2` scorecards on the same origin migrate into the new experience when there is no newer game or history. Browser storage cannot migrate automatically between domains, machines, or an opened local file. The original scorecard remains available for those situations.

## Development

Requires Node.js 22 or newer.

```sh
npm ci
npm run db:local
loop-kit ports run yahtzee web -- npm run dev -- --port '{port}'
```

On this machine, `yahtzee/web` is registered with the shared ports registry. The server binds only to `127.0.0.1`; the loop-kit helper publishes the registered HTTPS preview on the tailnet. On other machines, pass a deliberately configured development port to `npm run dev -- --port <port>`.

```sh
npm run build
npm test
npx playwright install chromium
npx playwright test
```

Browser tests expect the registered local URL by default; set `YAHTZEE_TEST_URL` to use another preview. Set `YAHTZEE_CHROMIUM_PATH` to reuse an installed Chromium executable.

For local authenticated QA, `wrangler.jsonc` enables `LOCAL_DEV`; requests to localhost can provide `x-local-user` to simulate distinct signed-in players. This works only on localhost with that explicit flag. The production manifest does not enable it. Production identities come from Sites authentication headers.

Named browser fixtures are available only on localhost: `?fixture=empty`, `typical`, `peak`, or `edge-cases`. They use the original app's Player 1–8 roster and simulated scores from the game rules. Fixture changes are never persisted.

## GitHub and Vercel

Vercel app: [yahtzee-scorecard-phi.vercel.app](https://yahtzee-scorecard-phi.vercel.app).

Source repository: [matiasconcha11/yahtzee-scorecard](https://github.com/matiasconcha11/yahtzee-scorecard). The Vercel project is `yahtzee-scorecard` in `matias-conchas-projects`.

Vercel uses Node.js 24, a dedicated Neon Free Postgres database, and Neon Auth email/password accounts. The game engine, interface, room permissions, and scoring are shared with the Sites version. The server adapter discards client-supplied identity headers and derives the player ID from a verified session.

Server-only environment variables:

- `DATABASE_URL`: the dedicated Neon connection string.
- `NEON_AUTH_BASE_URL`: the Neon Auth service URL supplied by the integration.
- `NEON_AUTH_COOKIE_SECRET`: a random secret of at least 32 characters for signed session cookies.

```sh
vercel env pull .env.local --environment=preview
npm run db:vercel
npm run build:vercel
vercel deploy --environment preview
```

The build emits `.vercel/output` with a bundled Node.js function and routes. Never commit `.env.local`, `.vercel`, generated output, or credentials. Schema migrations are explicit and idempotent; requests do not create tables. Automatic Git deployments are disabled; deploy explicitly with the Vercel CLI. The GitHub connection is retained.

For local testing of the actual Vercel adapter, run:

```sh
loop-kit ports run yahtzee web -- node --watch --env-file=.env.local scripts/dev-vercel.mjs --port '{port}'
YAHTZEE_VERCEL_TEST=1 npx playwright test vercel-browser.spec.js
```

The dedicated end-to-end test uses reserved `example.invalid` addresses and completes a shared game through the real auth service and database. These are isolated QA player accounts, not user fixtures.

Sites continues to use ChatGPT sign-in and D1. Its existing profiles and history remain there; they are not silently mapped onto unrelated Neon identities. Browser-local history is origin-specific. Export results from the old site before moving devices or domains.

The Neon Auth SDK is pinned. Dependency overrides select patched Better Auth and Zod versions; retain the auth/session end-to-end test when updating these dependencies.

## Architecture and deployment

- `src/engine.js`: shared rules, turn transitions, scoring, summaries, and rivalry calculations.
- `src/client.js`: browser interface, local profiles and persistence, exports, room polling, cloud sync.
- `src/worker.js`: authenticated profiles, private history, room membership, permissions, and optimistic concurrency with D1.
- `src/legacy.js`: conversion of the original scorecard state.
- `public/`: responsive interface, stylesheet, and icon. The original `index.html` supplies the classic view.
- `drizzle/`: immutable SQL migrations and journal packaged by Sites.
- `scripts/build.mjs`: bundles the browser and Worker into `dist/server/index.js`.
- `.openai/hosting.json`: hosted Site identity and D1 binding. No production secrets are needed in source.

Deploy through the Sites skill workflow: build and test, push the exact source commit to the registered Site repository, package its Worker and migrations, save a version, and deploy. The GitHub repository remains the source project and is mirrored to the Site source repository for releases. Local Wrangler storage is separate from the hosted D1 database.

Room updates use one request at a time, conditional responses for unchanged rooms, and an immediate refresh when the tab regains focus. Visible spectators poll every 800 ms; the active player polls every 2.5 seconds, lobby members every second, finished tables every 3 seconds, and other pages every 5 seconds. Hidden tabs stop polling, and connection failures back off with jitter. Rival keep selections can interrupt a roll animation so newer state stays visible. Your own keep selections appear immediately and save in ordered batches; rerolls wait for them to finish. Version conflicts refresh and retry the explicit keep choice only if the same turn and roll are still active. Reopening an invite link restores a member's seat. Real-dice games rely on players entering honest scores and applying physical joker placement; local records are marked separately from room results. There is no public ranked leaderboard.

The manifest supports adding the app to a home screen. It does not cache the app for offline launches. Once loaded, local gameplay needs no server; cloud sync and rooms need connectivity. The standalone original `index.html` remains usable offline.

## License

MIT. See [LICENSE](LICENSE).

## Neon agent tooling

Official project-local skills live in `.agents/skills/neon`, `neon-postgres`, and `neon-auth`; `skills-lock.json` pins their upstream revision. Check with `neon skills status`. No unrelated agents or global skills were installed.

`.codex/config.toml` adds the `Neon` HTTP MCP server using OAuth, pinned to the existing `withered-bird-50588244` project. It stores no API key. Open Codex in this repository and complete the first-use OAuth sign-in, or run `codex mcp login Neon` here. The repo must be trusted for its project-scoped config to load.

The ignored `.neon` context links the existing project, organization, and `main` branch. It was created with `--no-env-pull`, preserving the Vercel-provided database and AWS environment variables. No `neon.ts` was created and no replacement infrastructure was provisioned.

The production aliases `https://yahtzee-scorecard-phi.vercel.app` and `https://yahtzee-scorecard-matias-conchas-projects.vercel.app` are registered in Neon Auth's trusted-domain allowlist. Add exact trusted origins when introducing a new domain; do not broadly allow all Vercel projects.

## Performance

Vercel serves the HTML, fingerprinted JavaScript, and combined CSS from its CDN. The API runs in `iad1`, beside the existing Neon database. Active room reads use one database query and return an empty 304 response when the authenticated member already has the latest version. Online state excludes undo snapshots; local undo is preserved. `Server-Timing` on full API responses reports authentication time, database time, query count, and total handler time.

Measurements, tradeoffs, and the repeatable live benchmark are documented in [docs/performance.md](docs/performance.md).
