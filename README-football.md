# What’s the Odds?

Pick your games. Follow the action. See how you did.

## Make Your Picks

Choose a winner, spread, or Over/Under. Tap **Add to My Slip** to save. Tap a highlighted choice to clear it, or the red × to remove a game. Your saved lines stay fixed.

## Know the Matchup

Open **More Insight** for the predicted score and **WHY**. Thin meters compare offense with defense: **#1 is best**, not a win chance. Missing ranks stay hidden.

Visit past weeks! Open **Recap & Stats** to see what decided each game and how WTO’s prediction did.

## Explore Your Team

**Team Info** has records, schedules, scoring graphs, and roster links. The main percentage fields show trends; **50% is midfield**.

## Play Trivia

Answer all ten questions to master a team. **Show Answer earns no credit.** Earn bronze at 1 team, silver at 6, a golden football at 16, and the trophy at 32. Quiz resets keep earned rewards.

## Make It Yours

Try Classic, Vintage, Halloween, or Christmas in **Settings**. Choose a home background and optional weather effects. Picks and progress stay on this device.

## Check Back

**Tuesday, 6 AM:** Results and new matchups. **Thursday, noon:** Updated lines. **Sunday, 6 AM:** Lines, injuries, and weather. All times are Eastern. Predictions are estimates.

## Stay Updated

At the bottom of **Settings**, tap **Update Now**. Turn off **Show update alerts** to hide popups; update checks continue. Your saved picks stay with you.

## Learn More — Understanding WTO Statistics

### Team trends and ATS

ATS means against the spread. Overall ATS includes all eligible games; Home ATS and Away ATS include only games at the respective venue. Cover percentage = covers ÷ (covers + failures to cover) × 100. Pushes are excluded. Over % = overs ÷ (overs + unders) × 100. Each point is cumulative through a completed week; future weeks are blank. Home games, byes and pushes can leave away ATS unchanged. A 50% rate means equal covers and misses, not a 50% chance of winning the next game. Always consider sample size: 1–0 and 6–0 both equal 100%.

### Reading the chart and filters

The horizontal axis is NFL week; the vertical axis is percentage. Each line represents a team. Favorites selects your favorite teams, All 32 selects the league, and + My Picks overlays your graded personal ATS or total selections. The overlay measures pick accuracy, not team cover frequency. A flat line during completed weeks may simply mean no qualifying result.

### Line accuracy — historical scatter plot

The horizontal axis represents combined points; the vertical axis represents home-team scoring margin. Hollow points represent historical closing market projections; filled points represent actual outcomes. Connecting segments show the difference for a game. Green actual points mean over, gray under, and gold push. The displayed game count is the number of unique eligible archived games in the selected teams, not necessarily every NFL game. The historical archive is labeled 2021–2025; coverage and closing-line accuracy require verification. These are market lines, not independent WTO forecasts.

### Worked example

Suppose the home team is favored by 3 and the total is 45. If the home team wins 34–20, actual margin is +14 and total is 54. The total error is +9 and home-margin error is +11. The home team covers and the game goes over. A home favorite listed at −3 corresponds to an expected home margin of +3; an underdog at +3 corresponds to −3. The historical chart's spread-sign mapping must be audited before interpreting directional bias.

### What can we learn?

Explore whether markets systematically underestimate scoring or particular teams, whether large favorites have larger errors, whether projected-total ranges have different over/under frequencies, and which teams have more variable outcomes. These are research questions, not conclusions established by the scatter plot. Historical patterns do not guarantee future results.

### Additional accuracy measures — proposed

Signed average error measures directional bias (actual minus projected). Mean absolute error measures typical miss size in points. Spread within 3 and total within 7 measure the fraction of eligible games with absolute errors at or below those thresholds. Standard deviation measures variability of errors. Report sample size and missing data with every measure. Separate spread accuracy and total accuracy scatter plots can use an equality diagonal; team bias and mean absolute error can use bar charts. These additional metrics and views are proposed, not currently implemented.

### WTO versus the market — proposed evaluation

Compare timestamped independent WTO predictions and closing market lines against the same verified final scores. Preserve original forecasts, use consistent sign conventions and samples, and avoid hindsight changes. Audit dates, duplicate games, missing lines, pushes and final scores before drawing conclusions. The 1,359 games seen in the December 9 screenshot are an observed chart count, not a verified complete historical dataset.

### INFO — Top 5 Team Trends

League, conference and division INFO pages rank teams by Over, Under, overall ATS cover and underdog ATS cover percentages. Choose season totals, cumulative through the selected week, or that week only. The season file is the source; scheduled games, unavailable grades and pushes are excluded from percentage denominators. W–L–P shows hits, misses and pushes. Underdog ATS excludes pick’em games and unknown market roles. Sort by exact percentage, then larger graded sample, then team abbreviation; display at most five teams. A 100% record on one game is not evidence of sustained performance.

Individual Team Info now includes the same four percentages and records, plus NFL list position calculated by the identical INFO ranking engine. Select season, through selected week or selected week only; the team week picker controls weekly views. A dash denotes no decisive graded games. Historical source reconciliation is in progress: recorded WTO grades may differ from external closing-line benchmarks; source disagreements are not silently overwritten.

### December 10 closing-source reconciliation

193 completed games passed a full arithmetic and unique-game check. Seven disputed games were compared with timestamped multi-book closing archives; five had their selected matched closing pair revised. Provider-specific historical observations and pregame grading fields remain intact. TeamRankings and ParlayLab aggregate comparisons are recorded in the December 10 audit checkpoint; differences remain where sources disagree or have not been individually reverified. Consensus points carry no single sportsbook price. Historical source review is not yet complete.

### December 15 grading integrity and recovery

All 15 completed Week 14 games now contribute to team trends. Fourteen previously missing ATS/total grades were recovered from stored, attributable, full-game pre-kickoff snapshots; they are **Last Verified**, not confirmed closing lines. The historical closing-source audit remains in progress. INFO and Team Info show completed games and separate ATS and O/U graded coverage; incomplete samples are explicitly labeled.

Before each results publication, stage the updated season ledger, run `node scripts/wto-team-betting-integrity.mjs --repair` to recover missing grades and rebuild the 32-team tracker, review the diff, then run `node scripts/wto-team-betting-integrity.mjs` to validate both files. If a complete attributable pre-kickoff snapshot or recorded closing pair is unavailable, or a grade conflicts with the selected pair, stop and investigate rather than inventing a line or silently treating the game as a miss. The read-only GitHub workflow also runs on relevant changes. Forecast archives and personal picks are not modified.

### Weekly team betting trends

Selecting a week in either the top week bar or the team week selector synchronizes both selectors, highlights the schedule row, and refreshes Season Snapshot and Team Betting Trends together using completed results from Week 1 through the selected week. The ranking period defaults to Through selected week, with explicit Season totals and Selected week only comparison options that update both panels. Selecting another week returns both panels to cumulative mode. League INFO weekly ranking defaults to the same cumulative cutoff. A bye does not add a result; an unplayed week retains earlier cumulative records; no decisive sample shows a dash rather than a zero-percent rate. Integrity tests independently recalculate all 32 teams for each of Weeks 1–18, as well as cumulative periods and snapshot records using the ledger scores and matching market lines.
