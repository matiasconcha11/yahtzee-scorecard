# Yahtzee Club

## Product direction

Make the table the center of the experience. Preserve physical-dice play, make virtual play immediate, and let a familiar group play across devices. Player identity connects finished games into a personal story and recurring rivalries.

The first release supports the full 13-round game in all three settings, up to eight players, persistent profiles, private history, rematches, scoring details, category averages, earned milestones, head-to-head drilldowns, and portable results. Server-generated virtual rolls and revision-checked turns make remote play consistent. Local game results remain explicitly local-source records.

## Decisions

- December 10 design correction: use the original HTML scorecard as the visual and layout foundation. Restore Fredoka, light surfaces, individual player colors, the horizontal desktop board, and the vertical phone board. Keep new modes, records, and rooms secondary to playing.

- Keep the original scorecard as the classic view and offer same-origin migration of its saved state.
- Offer local play without sign-in. Sites uses ChatGPT sign-in; Vercel uses a dedicated Neon database and managed Neon Auth email/password accounts. Keep the two identity namespaces separate.
- Support physical and virtual dice within online rooms. The dice mode belongs to a table; all players use that mode for the match.
- Use explicit host-controlled starts and rematches. Invite codes grant discovery; a joined authenticated identity owns its seat.
- Record shared ties, compare rivals by stable player IDs, and keep solo practice out of multiplayer win counts.
- Use CSV for analysis and JSON for complete portable scorecards. Escape spreadsheet formula prefixes in player names.
- Poll visible rooms every two seconds. Compare-and-swap updates prevent duplicate rolls, stale turns, and lost writes.

## Next creative possibilities

These are candidate extensions, not shipped features:

- Seasons for a regular friend group, with best-of series and a shared trophy cabinet.
- Upper-bonus frequency over time and comeback stories.
- A daily seeded solo challenge with identical randomness and an explicitly separate score record.
- Optional sound and haptics. Result cards are already downloadable as PNG.
- Saved groups. Hosts can already remove lobby players and close unstarted rooms; guests can leave.
- Spectator seats and reconnect presence indicators.
- A match archive importer with explicit duplicate detection and local-record provenance.

## Verification boundary

The automated suite covers game rules, joker cases, score validation, undo, legacy migration, real D1-backed room authorization and concurrent writes, history visibility, complete matches, rematches, exports, reload persistence, two-browser rooms, and phone layout scenarios.

Sites browser identities are test substitutes. The Vercel browser suite also exercises the real Neon signup, session cookies, shared room completion, sign-out/sign-in, and recovered history. Existing Sites identities are not silently reassigned to Neon users.
