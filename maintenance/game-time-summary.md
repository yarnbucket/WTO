# Game time summary

The existing More Insight panel reads a pregame canonical revision, the exact verified Week 15 original baseline if needed, the prior-week final ledger, historical head-to-head archive, and optional researched snapshots. It never rewrites model projections, forecast locks, user picks or market grading.

Research snapshots are keyed by season, week, game ID, teams and kickoff; capture and source timestamps must precede kickoff. Preserve the initial projection and capture each game before kickoff, with exact season/game and source links. No retrospective research should be presented as pregame. The 2026 Week 15 ATL–WAS pilot is a saved research snapshot (not a canonical forecast lock). Include verified records, last five results, market capture/provider, official injuries (flag final inactives), preview coverage, history scope, both paths to win and any documented expert disagreement. No invented values or weather adjustment; source timestamp is not a native quote timestamp. Missing AP/ESPN coverage must remain explicitly flagged. Directional spread/total comparisons must be tied to the same original projection and market timestamp.

Do not overwrite or backdate existing research. For another checkpoint, retain the previous capture separately and review schema/selection before introducing multiple revisions. The existing publisher does not yet automatically capture these snapshots; that integration and remaining weekly research are a follow-up, not part of this UI pilot.

Local focused verification: node --test tests/wto-game-time-summary.test.mjs tests/wto-matchup-read.test.mjs tests/wto-matchup-simplification.test.mjs tests/wto-ui-lib.test.mjs tests/sec-004c-cache.test.cjs
