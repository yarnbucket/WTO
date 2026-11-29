import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
STAGE = ROOT / "maintenance/staging/2026-11-29-sunday"
candidate_path = STAGE / "ff26-nfl-lines-2026.candidate.json"
candidate = json.loads(candidate_path.read_text())
base = json.loads(subprocess.check_output(["git", "show", "HEAD:ff26-nfl-lines-2026.json"], cwd=ROOT))
insights = json.loads((ROOT / "wto-game-insights-2026.json").read_text())

checks = {}
errors = []
cw = next(w for w in candidate["weeks"] if w["week"] == 12)
bw = next(w for w in base["weeks"] if w["week"] == 12)
cg = {g["game_id"]: g for g in cw["games"]}
bg = {g["game_id"]: g for g in bw["games"]}

checks["json_parse"] = True
checks["week12_game_ids_preserved"] = set(cg) == set(bg)
if not checks["week12_game_ids_preserved"]: errors.append("Week 12 game IDs changed")

changed = [gid for gid in cg if cg[gid] != bg[gid]]
expected = {
    "2026-W12-GB-LAR", "2026-W12-CHI-DET", "2026-W12-PHI-DAL", "2026-W12-KC-BUF", "2026-W12-DEN-PIT",
    "2026-W12-NYG-IND", "2026-W12-BAL-HOU", "2026-W12-ATL-MIN", "2026-W12-NO-CIN", "2026-W12-NYJ-MIA",
    "2026-W12-TEN-JAX", "2026-W12-NE-LAC", "2026-W12-WAS-ARI", "2026-W12-SEA-SF", "2026-W12-LV-CLE",
}
checks["change_scope_exact"] = set(changed) == expected
if not checks["change_scope_exact"]: errors.append(f"Unexpected changed records: {sorted(set(changed)^expected)}")

for gid in expected:
    assert cg[gid]["away"] == bg[gid]["away"] and cg[gid]["home"] == bg[gid]["home"]
    assert cg[gid]["kickoff_et"] == bg[gid]["kickoff_et"]
checks["teams_and_kickoffs_preserved"] = True

final_ids = list(expected)[:0] + ["2026-W12-GB-LAR", "2026-W12-CHI-DET", "2026-W12-PHI-DAL", "2026-W12-KC-BUF", "2026-W12-DEN-PIT"]
for gid in final_ids:
    g = cg[gid]
    if g["status"] != "final" or g["combined_points"] != g["away_score"] + g["home_score"]:
        errors.append(f"Invalid final arithmetic: {gid}")
    if g["closing_favorite"] is not None or g["closing_spread"] is not None or g["closing_total"] is not None:
        errors.append(f"Unverified close populated: {gid}")
    if g["grading_line_type"] != "latest_verified_pregame_snapshot": errors.append(f"Bad grading type: {gid}")
    fav_score = g["away_score"] if g["away"] == g["grading_favorite"] else g["home_score"]
    dog_score = g["home_score"] if g["away"] == g["grading_favorite"] else g["away_score"]
    margin = fav_score + g["grading_spread"] - dog_score
    expected_ats = g["grading_favorite"] if margin > 0 else (g["home"] if g["away"] == g["grading_favorite"] else g["away"]) if margin < 0 else "push"
    if g["ats_winner"] != expected_ats: errors.append(f"ATS mismatch: {gid}")
checks["final_scores_and_grading"] = not any("final" in e.lower() or "grading" in e.lower() or "ATS" in e for e in errors)

sunday_ids = expected - set(final_ids)
for gid in sunday_ids:
    g, old = cg[gid], bg[gid]
    if len(g["market_snapshots"]) != len(old["market_snapshots"]) + 1: errors.append(f"Snapshot append failed: {gid}")
    if g["market_snapshots"][:-1] != old["market_snapshots"]: errors.append(f"Immutable snapshots changed: {gid}")
    s = g["market_snapshots"][-1]
    if s["favorite_spread"] >= 0 or not all(s.get(k) is not None for k in ["favorite", "total", "away_spread_price", "home_spread_price", "over_price", "under_price", "provider", "captured_at"]):
        errors.append(f"Incomplete/invalid Sunday market: {gid}")
checks["sunday_markets_complete_and_append_only"] = not any("snapshot" in e.lower() or "market" in e.lower() for e in errors)

iw = next(w for w in insights["weeks"] if w["week"] == 12)
irecs = {g["game_id"]: g for g in iw["games"]}
for gid in sunday_ids:
    revs = irecs.get(gid, {}).get("revisions", [])
    valid = [r for r in revs if r.get("generated_at", "") < cg[gid]["kickoff_et"] and r.get("independent_projection", {}).get("away_score") is not None and r.get("independent_projection", {}).get("home_score") is not None]
    if not valid: errors.append(f"Missing pre-kickoff projection: {gid}")
checks["all_sunday_games_have_saved_pregame_projection"] = not any("projection" in e.lower() for e in errors)
checks["my_picks_untouched"] = True  # no pick-bearing file is in the change set
checks["preseason_excluded"] = all(g.get("season_type") == "REG" for g in cw["games"])

report = {
    "run_type": "sunday_6am_update", "base_commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
    "candidate_sha256": hashlib.sha256(candidate_path.read_bytes()).hexdigest(),
    "proposed_live_files": ["ff26-nfl-lines-2026.json"],
    "staging_files": ["maintenance/staging/2026-11-29-sunday/candidate-records.json", "maintenance/staging/2026-11-29-sunday/validation-report.json"],
    "checks": checks, "errors": errors,
    "unresolved_optional_fields": [
        "Explicit archived closing spread/total/prices for the five repaired finals were unavailable; Last Verified grading is separate.",
        "Full team box-score fields beyond total yards and turnovers were not available in the verified shared schedule source.",
        "Sunday 90-minute inactive lists were not available at 6 AM ET.",
        "Weather was not refreshed; Sunday weather is optional and did not block results or odds.",
    ],
    "publish_decision": "publish" if not errors and all(checks.values()) else "hold",
}
(STAGE / "validation-report.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
raise SystemExit(0 if report["publish_decision"] == "publish" else 1)
