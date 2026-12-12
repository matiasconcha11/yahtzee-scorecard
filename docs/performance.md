# Live game performance

## Approach

Reduce work on the move and spectator update paths, preserve server authority, and measure the result. The checks cover authorization, concurrent moves, transient failures, local undo, online history, and two independent player sessions.

## Changes

- Serve the public shell and assets through Vercel's static CDN. Fingerprinted JS and combined, minified CSS use immutable caching; HTML revalidates. Original asset URLs remain available to older tabs. The API remains in `iad1`, alongside the existing database. See [Vercel static output](https://vercel.com/docs/build-output-api/primitives) and [routing configuration](https://vercel.com/docs/build-output-api/configuration).
- Remove undo snapshots from online state and discard legacy snapshots when loading an existing room. Local games retain undo. Existing rooms compact their stored state on their next mutation; no database migration is required.
- Read room membership and state in one query, without a preceding profile lookup. Authenticate every request and check membership before checking the client's ETag. Unauthorized clients receive an error even if they know the ETag. Public caches never store room responses.
- Return an empty 304 response for unchanged room versions. The tag includes the game ID and version. Finished rooms retain the idempotent history write before conditional validation, so a temporary failure to save a result can recover on a later read.
- Send pending keep selections in ordered batches, with immediate local feedback. A retry recomputes the requested mask against the refreshed state and only proceeds during the same turn and roll. Rerolls wait for pending batches.
- Patch rival keep selections without replacing the scoreboard or dice buttons. Rolls and turn changes still render the appropriate new board.
- Schedule the next poll after the current request finishes. Spectators wait 800 ms, the player whose turn it is waits 2.5 seconds, lobby players 1 second, finished rooms 3 seconds, and other visible pages 5 seconds. Hidden tabs stop. Focus and reconnect trigger a refresh. Failures back off exponentially with jitter, capped around 15 seconds.
- Add `Server-Timing` entries on full API responses for `auth`, `db`, `db_queries`, and `app`. These expose durations and counts, without SQL, identities, or credentials.

## Measurements

The pre-change live sample is in [performance/before.json](performance/before.json). It records a fresh browser load and twelve sequential room reads from this machine, after authentication warmup. This is a small diagnostic sample, not a load test or a field Core Web Vitals report.

| Work | Before | After |
| --- | --- | --- |
| Completed eight-player fixture, uncompressed state JSON | 121,115 bytes | 1,720 bytes (98.6% smaller) |
| Database queries per active room read | 2 | 1 |
| Unchanged lobby response body | 431 bytes | 0 bytes |
| Four rapid keep/release taps in the latency test | 4 successful writes | 2 successful batch writes |
| Scoreboard replacement for rival keep changes | Entire board | None |
| Static JS/CSS delivery | Function requests | CDN with fingerprinted assets |

The keep test injects 180 ms of latency and one version conflict; the assertion verifies two successful saves plus one retry. State sizes are uncompressed fixture JSON, not compressed transfer sizes. The original room read sample was roughly 200–240 ms end to end, including network time.

The production follow-up is in [performance/after.json](performance/after.json):

| Small live sample | Before | After |
| --- | --- | --- |
| Ordinary room read, median of 6 | 209.5 ms | 202.5 ms |
| Conditional room read, median of 6 | 206 ms, full response | 197 ms, empty response |
| CSS encoded body size, fresh browser load | 12,073 bytes in two requests | 9,969 bytes in one request |

Warm full room responses reported roughly 5 ms of server work, including about 3.6 ms of database time. This makes the remaining network and polling delay the larger latency targets. The timing differences above are too small and the sample too limited to establish a general end-to-end speedup. The reliable improvements are payload size, database query count, batching, DOM preservation, and CDN cache hits. Vercel omitted `Server-Timing` from the deployed 304 responses, so inspect the timing header on a full response. Production checks confirmed `x-vercel-cache: HIT` and immutable cache headers for fingerprinted assets.

## Repeat the measurement

Run `node scripts/benchmark-live.mjs`. Set `YAHTZEE_TEST_URL` to select a deployment, `YAHTZEE_BENCH_OUTPUT` to save the JSON, and `YAHTZEE_CHROMIUM_PATH` if Playwright's bundled browser is not installed.

The script creates its own disposable QA account and lobby, measures six ordinary and six conditional room reads, records browser resource timings, then closes the lobby. It does not print credentials or touch existing games. Run it before and after the same change, from the same location. Treat small timing differences as noisy; compare query counts, bytes, and cache headers as well.

Use the browser network panel's timing headers to distinguish database/authentication time from the user's network time. Keep raw results alongside any reported summary.

## Verification and remaining work

Tests verify compact eight-player games, unchanged local undo, ETag invalidation, authentication before conditional responses, single-query reads, history repair after a missing result, rapid keep batches, conflict recovery, interrupted requests, unchanged scoreboard DOM on rival keeps, and full two-account play with sign-out/sign-in recovery. CDN browser checks cover hashed assets, immutable headers, the original classic HTML, room URLs, and missing-file 404 responses.

Polling still bounds how quickly another player sees a move; its effective delay includes the polling interval and request latency. The next substantial latency improvement would be an authenticated push subscription with version-based catch-up on reconnect. Choose that using measured room propagation times and concurrent-player demand. Larger histories should get pagination and query-plan measurements as they grow. Neither should share the critical move path.
