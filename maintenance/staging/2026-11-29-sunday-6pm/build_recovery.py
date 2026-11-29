import copy
import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
STAGE = Path(__file__).resolve().parent
LEDGER = ROOT / "ff26-nfl-lines-2026.json"
NOW = dt.datetime.now(dt.timezone.utc).isoformat()
NFL_RECAP = "https://www.nfl.com/news/2026-nfl-season-week-12-what-we-learned-from-sunday-s-games"
NFL_SCHEDULE = "https://www.nfl.com/schedules/2026/by-week/week-12"
PFR_SCHEDULE = "https://www.pro-football-reference.com/years/2026/games.htm"
BOYDS = "https://www.boydsbets.com/nfl-odds/"

FINALS = {
    "2026-W12-ATL-MIN": {
        "score": (14, 28), "grade": "Partially Accurate",
        "sources": [NFL_RECAP, "https://www.vikings.com/news/falcons-game-observations-takeaways-spark-flurry-in-4th-quarter-kirk-cousins-return"],
        "metrics": {"ATL_turnovers": 4, "ATL_rushing_yards": 197, "Bijan_Robinson_rushing": "27 carries, 151 yards"},
        "summary": "Minnesota broke a 14–14 tie by forcing four Atlanta turnovers, including two that set up short fourth-quarter scoring drives. WTO correctly projected Minnesota to win and cover, but its Under lean missed when the teams combined for 42 points, making the call Partially Accurate.",
    },
    "2026-W12-BAL-HOU": {
        "score": (23, 26), "grade": "Partially Accurate",
        "sources": [NFL_RECAP, "https://www.cbssports.com/nfl/gametracker/recap/NFL_20261129_BAL%40HOU/"],
        "metrics": {"C.J._Stroud_passing_yards": 346, "C.J._Stroud_passing_touchdowns": 2, "winning_field_goal_yards": 57, "overtime": True},
        "summary": "Houston erased a 10-point deficit and won in overtime on Ka'imi Fairbairn's 57-yard field goal after C.J. Stroud threw for 346 yards and two touchdowns. WTO got Houston's winner and the Over right, but Houston did not cover the stored 6.5-point grading spread, so the call was Partially Accurate.",
    },
    "2026-W12-NO-CIN": {
        "score": (9, 19), "grade": "Partially Accurate",
        "sources": [NFL_RECAP, "https://www.footballdb.com/scores/index.html"],
        "metrics": {"CIN_rushes": 34, "CIN_rushing_yards": 126, "NO_third_down_before_final_drive": "4/13", "NO_fourth_down": "0/4", "NO_red_zone_before_final_drive": "0/3"},
        "summary": "Cincinnati controlled the rain-soaked game with 34 rushes for 126 yards, while New Orleans repeatedly failed in short yardage and went 0-for-4 on fourth down. WTO correctly called Cincinnati to win and cover, but its Over lean missed badly, making the call Partially Accurate.",
    },
    "2026-W12-NYG-IND": {
        "score": (34, 30), "grade": "Partially Accurate",
        "sources": [NFL_RECAP, "https://www.sportsnet.ca/nfl/article/nfl-week-12-roundup-giants-rally-to-top-colts/"],
        "metrics": {"J.J._McCarthy_passing_yards": 268, "Jonathan_Taylor_rushing_yards": 133, "Xavier_Gipson_touchdowns": "one rushing, one punt return"},
        "summary": "The Giants erased a 10-point fourth-quarter deficit with two touchdowns in 184 seconds, including Xavier Gipson's decisive punt-return score. WTO got the Giants winner and the Over right; its stored ATS call was NO EDGE and the Giants did not cover 5.5, so the call was Partially Accurate.",
    },
    "2026-W12-NYJ-MIA": {
        "score": (23, 12), "grade": "Missed",
        "sources": [NFL_RECAP, "https://www.sportsnet.ca/nfl/article/jets-get-first-win-in-miami-since-2014-over-reeling-dolphins/"],
        "metrics": {"Geno_Smith_passing_yards": 243, "Geno_Smith_passing_touchdowns": 1, "Isaiah_Davis_kick_return_yards": 93},
        "summary": "Geno Smith threw for 243 yards and a touchdown, and Isaiah Davis' 93-yard kickoff return set up another Jets score in a 23–12 win. WTO's Under lean hit, but its straight-up projection was NO EDGE and its Miami ATS lean missed, so the overall call was Missed.",
    },
    "2026-W12-TEN-JAX": {
        "score": (20, 37), "grade": "Partially Accurate",
        "sources": [NFL_RECAP, "https://www.footballdb.com/scores/index.html"],
        "metrics": {"Trevor_Lawrence_passing": "25/31, 258 yards", "Chris_Rodriguez_rushing_touchdowns_first_half": 3, "Cam_Ward_passing_yards": 253, "Carnell_Tate_receiving": "8 receptions, 141 yards"},
        "summary": "Jacksonville scored touchdowns on its first four possessions, with Chris Rodriguez Jr. rushing for three first-half scores, and built a lead Tennessee could not erase. WTO correctly called Jacksonville to win and cover, but its Under lean missed the 57-point total, making the call Partially Accurate.",
    },
}

data = json.loads(LEDGER.read_text())
base_sha = hashlib.sha256(LEDGER.read_bytes()).hexdigest()
week = next(w for w in data["weeks"] if w["week"] == 12)
games = {g["game_id"]: g for g in week["games"]}

for gid, record in FINALS.items():
    g = games[gid]
    away_score, home_score = record["score"]
    kickoff = dt.datetime.fromisoformat(g["kickoff_et"].replace("Z", "+00:00"))
    eligible = [s for s in g.get("market_snapshots", []) if dt.datetime.fromisoformat(s["captured_at"].replace("Z", "+00:00")) < kickoff]
    snap = max(eligible, key=lambda s: dt.datetime.fromisoformat(s["captured_at"].replace("Z", "+00:00")))
    fav, spread, total = snap["favorite"], snap["favorite_spread"], snap["total"]
    fav_score = away_score if g["away"] == fav else home_score
    dog_score = home_score if g["away"] == fav else away_score
    ats_margin = fav_score + spread - dog_score
    ats_winner = fav if ats_margin > 0 else (g["home"] if g["away"] == fav else g["away"]) if ats_margin < 0 else "push"
    combined = away_score + home_score
    g.update({
        "status": "final", "away_score": away_score, "home_score": home_score,
        "straight_up_winner": g["away"] if away_score > home_score else g["home"],
        "combined_points": combined, "ats_winner": ats_winner,
        "total_result": "over" if combined > total else "under" if combined < total else "push",
        "verified_at": NOW,
        "grading_favorite": fav, "grading_spread": spread, "grading_total": total,
        "grading_provider": snap["provider"], "grading_market_as_of": snap["captured_at"],
        "grading_verified_at": NOW, "grading_line_type": "latest_verified_pregame_snapshot",
        "closing_favorite": None, "closing_spread": None, "closing_total": None,
        "closing_away_spread_price": None, "closing_home_spread_price": None,
        "closing_over_price": None, "closing_under_price": None,
        "closing_provider": None, "closing_timestamp": None,
        "prediction_grade": record["grade"], "postgame_summary": record["summary"],
    })
    g["result_sources"] = [{"provider": "NFL", "url": record["sources"][0], "verified_at": NOW}, {"provider": "independent recap/box score", "url": record["sources"][1], "verified_at": NOW}]
    g["closing_unavailable"] = {
        "checked_at": NOW,
        "reason": "No source-explicit compatible archived closing spread, total and prices were verified. The latest stored verified pregame snapshot is used only for grading and remains labeled Last Verified.",
        "attempted_sources": [NFL_SCHEDULE, PFR_SCHEDULE, BOYDS],
    }
    g.setdefault("closing_followups", []).append({
        "checked_at": NOW, "attempted_sources": [NFL_SCHEDULE, PFR_SCHEDULE, BOYDS],
        "unavailable_fields": ["closing_favorite", "closing_spread", "closing_total", "closing_away_spread_price", "closing_home_spread_price", "closing_over_price", "closing_under_price"],
        "reason": "The final was verified, but no checked source explicitly labeled a compatible archived closing market. Last Verified grading remains separate.",
    })
    g["box_score"] = {
        "providers": ["NFL", "independent recap/box score"], "source_urls": record["sources"], "verified_at": NOW,
        "available_metrics": copy.deepcopy(record["metrics"]),
        "unavailable_fields": ["complete_team_box_score", "first_downs", "net_passing_yards", "rushing_yards_by_team", "turnovers_by_team", "third_down_by_team", "red_zone_by_team", "sacks_yards_lost_by_team"],
    }
    g["postgame_evidence"] = {
        "providers": ["NFL", "independent recap/box score"], "source_urls": record["sources"], "verified_at": NOW,
        "scope": "this_game_only", "metrics": {**copy.deepcopy(record["metrics"]), "final_score": f"{g['away']} {away_score}, {g['home']} {home_score}"},
        "grading_market": {"favorite": fav, "spread": spread, "total": total, "provider": snap["provider"], "market_as_of": snap["captured_at"], "line_type": "latest_verified_pregame_snapshot"},
        "grade": record["grade"],
    }

data["updated_at"] = NOW
candidate = STAGE / "ff26-nfl-lines-2026.candidate.json"
candidate.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")

records = {
    "run_type": "sunday_6pm_final_conditional_recovery", "generated_at": NOW,
    "base_commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
    "base_file_sha256": base_sha, "result_repairs": list(FINALS),
    "retry_scope": "Only newly available verified early-window finals; late-window and Sunday-night games were not treated as final.",
    "sources": sorted({u for r in FINALS.values() for u in r["sources"]}),
    "prohibited_outputs": {"post_kickoff_odds_created": False, "post_kickoff_predictions_created": False, "my_picks_changed": False},
}
(STAGE / "candidate-records.json").write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n")
print(candidate)
