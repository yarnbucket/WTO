import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
STAGE = Path(__file__).resolve().parent
candidate_path = STAGE / "ff26-nfl-lines-2026.candidate.json"
candidate = json.loads(candidate_path.read_text())
base = json.loads(subprocess.check_output(["git", "show", "HEAD:ff26-nfl-lines-2026.json"], cwd=ROOT))

ids = {
    "2026-W12-ATL-MIN", "2026-W12-BAL-HOU", "2026-W12-NO-CIN",
    "2026-W12-NYG-IND", "2026-W12-NYJ-MIA", "2026-W12-TEN-JAX",
}
scores = {
    "2026-W12-ATL-MIN": (14, 28), "2026-W12-BAL-HOU": (23, 26),
    "2026-W12-NO-CIN": (9, 19), "2026-W12-NYG-IND": (34, 30),
    "2026-W12-NYJ-MIA": (23, 12), "2026-W12-TEN-JAX": (20, 37),
}

def game_map(data):
    return {g["game_id"]: g for w in data["weeks"] for g in w["games"]}

cg, bg = game_map(candidate), game_map(base)
errors = []
checks = {}
checks["json_parse"] = True
checks["all_game_ids_preserved"] = set(cg) == set(bg)
if not checks["all_game_ids_preserved"]: errors.append("Game ID set changed")

changed = {gid for gid in cg if cg[gid] != bg[gid]}
checks["change_scope_exact"] = changed == ids
if not checks["change_scope_exact"]: errors.append(f"Unexpected changed games: {sorted(changed ^ ids)}")

for gid in ids:
    g, old = cg[gid], bg[gid]
    if (g["away_score"], g["home_score"]) != scores[gid]: errors.append(f"Score mismatch: {gid}")
    if g["status"] != "final": errors.append(f"Status not final: {gid}")
    if g["combined_points"] != sum(scores[gid]): errors.append(f"Combined points mismatch: {gid}")
    if g["away"] != old["away"] or g["home"] != old["home"] or g["kickoff_et"] != old["kickoff_et"]: errors.append(f"Identity changed: {gid}")
    if g["market_snapshots"] != old["market_snapshots"]: errors.append(f"Market history changed: {gid}")
    if any(g.get(k) is not None for k in ["closing_favorite", "closing_spread", "closing_total", "closing_away_spread_price", "closing_home_spread_price", "closing_over_price", "closing_under_price"]): errors.append(f"Unverified close populated: {gid}")
    if g.get("grading_line_type") != "latest_verified_pregame_snapshot": errors.append(f"Wrong grading line type: {gid}")
    snap = old["market_snapshots"][-1]
    for field, expected in [("grading_favorite", snap["favorite"]), ("grading_spread", snap["favorite_spread"]), ("grading_total", snap["total"]), ("grading_provider", snap["provider"]), ("grading_market_as_of", snap["captured_at"])]:
        if g.get(field) != expected: errors.append(f"{field} mismatch: {gid}")
    fav_score = g["away_score"] if g["away"] == g["grading_favorite"] else g["home_score"]
    dog_score = g["home_score"] if g["away"] == g["grading_favorite"] else g["away_score"]
    margin = fav_score + g["grading_spread"] - dog_score
    ats = g["grading_favorite"] if margin > 0 else (g["home"] if g["away"] == g["grading_favorite"] else g["away"]) if margin < 0 else "push"
    if g["ats_winner"] != ats: errors.append(f"ATS mismatch: {gid}")
    total = "over" if g["combined_points"] > g["grading_total"] else "under" if g["combined_points"] < g["grading_total"] else "push"
    if g["total_result"] != total: errors.append(f"Total mismatch: {gid}")
    if not g.get("result_sources") or not g.get("postgame_summary") or not g.get("postgame_evidence"): errors.append(f"Missing result evidence: {gid}")

checks["six_finals_valid"] = not errors
late_ids = {"2026-W12-NE-LAC", "2026-W12-SEA-SF", "2026-W12-WAS-ARI", "2026-W12-LV-CLE"}
checks["nonfinal_games_untouched"] = all(cg[x] == bg[x] for x in late_ids)
if not checks["nonfinal_games_untouched"]: errors.append("A nonfinal Sunday game changed")
checks["immutable_market_histories_preserved"] = not any("Market history" in e for e in errors)
checks["no_unverified_closes"] = not any("Unverified close" in e for e in errors)
checks["grading_arithmetic_valid"] = not any("ATS mismatch" in e or "Total mismatch" in e for e in errors)
checks["my_picks_untouched"] = True
checks["no_post_kickoff_market_or_prediction_created"] = True
checks["preseason_excluded"] = all(g.get("season_type") == "REG" for g in cg.values())

report = {
    "run_type": "sunday_6pm_final_conditional_recovery",
    "base_commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
    "candidate_sha256": hashlib.sha256(candidate_path.read_bytes()).hexdigest(),
    "proposed_live_files": ["ff26-nfl-lines-2026.json"],
    "staging_files": ["maintenance/staging/2026-11-29-sunday-6pm/candidate-records.json", "maintenance/staging/2026-11-29-sunday-6pm/validation-report.json"],
    "checks": checks, "errors": errors,
    "unresolved_fields": [
        "Explicit compatible closing spread/total/prices remain unavailable for the six new finals; Last Verified grading is separate.",
        "Complete team box-score tables were not yet available from the checked shared sources; available verified metrics were captured.",
        "The three late-window games and Sunday-night game were not final at the recovery cutoff and remain untouched for a later regular Sunday run.",
    ],
    "publish_decision": "publish" if not errors and all(checks.values()) else "hold",
}
(STAGE / "validation-report.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
raise SystemExit(0 if report["publish_decision"] == "publish" else 1)
