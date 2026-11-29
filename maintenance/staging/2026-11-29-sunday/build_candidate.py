import copy
import datetime as dt
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
LEDGER = ROOT / "ff26-nfl-lines-2026.json"
STAGE = ROOT / "maintenance/staging/2026-11-29-sunday"
NOW = dt.datetime.now(dt.timezone.utc).isoformat()
MARKET_AS_OF = "2026-11-28T22:42:00-05:00"
ODDS_URL = "https://www.boydsbets.com/nfl-odds/"
NFL_SCHEDULE = "https://www.nfl.com/schedules/2026/by-week/week-12"
PFR_SCHEDULE = "https://www.pro-football-reference.com/years/2026/games.htm"

FINALS = {
    "2026-W12-GB-LAR": (13, 26, {"GB": (244, 3), "LAR": (373, 1)}, "Unavailable",
        "Los Angeles broke a 13–13 halftime tie by scoring all 13 second-half points and won the turnover margin 3–1. WTO had no saved pregame projection for this game, so the forecast is not graded."),
    "2026-W12-CHI-DET": (39, 35, {"CHI": (458, 1), "DET": (549, 1)}, "Missed",
        "Chicago won 39–35 even though Detroit gained 549 yards to Chicago's 458, with one turnover by each team; the available team totals do not support a narrower causal claim. WTO projected Detroit 27–25, so the winner call missed."),
    "2026-W12-PHI-DAL": (39, 38, {"PHI": (369, 1), "DAL": (416, 1)}, "Missed",
        "Philadelphia scored 22 fourth-quarter points to turn a 31–17 deficit into a 39–38 win. WTO projected Dallas 30–22, so the winner and game shape missed."),
    "2026-W12-KC-BUF": (10, 13, {"KC": (241, 0), "BUF": (230, 2)}, "Partially Accurate",
        "Buffalo held Kansas City to 10 points and won 13–10 despite two Bills turnovers and none by Kansas City. WTO correctly projected Buffalo by two, but its 26–24 score was far too high, making the call Partially Accurate."),
    "2026-W12-DEN-PIT": (5, 27, {"DEN": (205, 3), "PIT": (247, 1)}, "Missed",
        "Pittsburgh held Denver to 205 yards and benefited from a 3–1 turnover advantage in a 27–5 win. WTO projected Denver 21–20, so the winner, margin and scoring call missed."),
}

# DraftKings column from the source board, last updated at MARKET_AS_OF.
SUNDAY = {
    "2026-W12-NYG-IND": ("NYG", -5.5, 41.5, -107, -112, -111, -108),
    "2026-W12-BAL-HOU": ("HOU", -6.5, 47.5, -105, -114, -106, -113),
    "2026-W12-ATL-MIN": ("MIN", -6.5, 41.5, -105, -114, -109, -110),
    "2026-W12-NO-CIN": ("CIN", -9.5, 48.5, -109, -110, -109, -110),
    "2026-W12-NYJ-MIA": ("NYJ", -5.5, 39.5, -110, -109, -117, -103),
    "2026-W12-TEN-JAX": ("JAX", -14.0, 48.5, -115, -105, -105, -115),
    "2026-W12-NE-LAC": ("NE", -3.0, 35.5, -118, -101, -104, -116),
    "2026-W12-WAS-ARI": ("WAS", -6.5, 41.5, -113, -106, -109, -110),
    "2026-W12-SEA-SF": ("SEA", -1.5, 41.5, -108, -111, -107, -113),
    "2026-W12-LV-CLE": ("CLE", -6.0, 38.5, -110, -109, -109, -110),
}

def side_spreads(g, favorite, spread):
    return (spread, -spread) if g["away"] == favorite else (-spread, spread)

data = json.loads(LEDGER.read_text())
base_sha256 = hashlib.sha256(LEDGER.read_bytes()).hexdigest()
week = next(w for w in data["weeks"] if w["week"] == 12)
games = {g["game_id"]: g for g in week["games"]}
changed = []

for gid, (away_score, home_score, stats, grade, summary) in FINALS.items():
    g = games[gid]
    snap = g["market_snapshots"][-1]
    fav = snap["favorite"]
    spread = snap["favorite_spread"]
    total = snap["total"]
    fav_score = away_score if g["away"] == fav else home_score
    dog_score = home_score if g["away"] == fav else away_score
    ats_margin = fav_score + spread - dog_score
    g.update({
        "status": "final", "away_score": away_score, "home_score": home_score,
        "straight_up_winner": g["away"] if away_score > home_score else g["home"],
        "combined_points": away_score + home_score,
        "ats_winner": fav if ats_margin > 0 else (g["home"] if g["away"] == fav else g["away"]) if ats_margin < 0 else "push",
        "total_result": "over" if away_score + home_score > total else "under" if away_score + home_score < total else "push",
        "verified_at": NOW,
        "grading_favorite": fav, "grading_spread": spread, "grading_total": total,
        "grading_provider": snap["provider"], "grading_market_as_of": snap.get("captured_at"),
        "grading_verified_at": NOW, "grading_line_type": "latest_verified_pregame_snapshot",
        "closing_favorite": None, "closing_spread": None, "closing_total": None,
        "closing_away_spread_price": None, "closing_home_spread_price": None,
        "closing_over_price": None, "closing_under_price": None,
        "closing_provider": None, "closing_timestamp": None,
        "prediction_grade": grade, "postgame_summary": summary,
    })
    g["result_sources"] = [
        {"provider": "NFL", "url": NFL_SCHEDULE, "verified_at": NOW},
        {"provider": "Pro-Football-Reference", "url": PFR_SCHEDULE, "verified_at": NOW},
    ]
    g["closing_unavailable"] = {
        "checked_at": NOW,
        "reason": "No source-explicit archived closing spread, total and prices were verified. The latest stored verified pregame snapshot is used only for grading and remains labeled Last Verified.",
        "attempted_sources": [NFL_SCHEDULE, PFR_SCHEDULE, g["schedule_source_url"]],
    }
    g.setdefault("closing_followups", []).append({
        "checked_at": NOW,
        "attempted_sources": [NFL_SCHEDULE, PFR_SCHEDULE, g["schedule_source_url"]],
        "unavailable_fields": ["closing_favorite", "closing_spread", "closing_total", "closing_away_spread_price", "closing_home_spread_price", "closing_over_price", "closing_under_price"],
        "reason": "Final scores were verified, but these sources did not explicitly identify a compatible archived closing market. Last Verified grading remains separate.",
    })
    g["box_score"] = {
        "provider": "Pro-Football-Reference", "source_url": PFR_SCHEDULE, "verified_at": NOW,
        "away": {"team": g["away"], "total_yards": stats[g["away"]][0], "turnovers": stats[g["away"]][1]},
        "home": {"team": g["home"], "total_yards": stats[g["home"]][0], "turnovers": stats[g["home"]][1]},
        "unavailable_fields": ["first_downs", "net_passing_yards", "rushing_yards", "third_down", "red_zone", "sacks_yards_lost"],
    }
    g["postgame_evidence"] = {
        "provider": "NFL and Pro-Football-Reference", "source_url": PFR_SCHEDULE, "verified_at": NOW,
        "metrics": {f"{g['away']}_total_yards": stats[g["away"]][0], f"{g['away']}_turnovers": stats[g["away"]][1], f"{g['home']}_total_yards": stats[g["home"]][0], f"{g['home']}_turnovers": stats[g["home"]][1], "final_score": f"{g['home']} {home_score}, {g['away']} {away_score}"},
        "comparison_to_prediction": summary.split("WTO", 1)[-1].strip() if "WTO" in summary else "No saved pregame projection.",
    }
    changed.append(gid)

for gid, vals in SUNDAY.items():
    g = games[gid]
    fav, spread, total, ap, hp, op, up = vals
    away_spread, home_spread = side_spreads(g, fav, spread)
    snap = {
        "favorite": fav, "favorite_spread": spread, "total": total,
        "away_spread": away_spread, "home_spread": home_spread,
        "away_spread_price": ap, "home_spread_price": hp,
        "over_price": op, "under_price": up,
        "provider": "DraftKings via BoydsBets", "source_url": ODDS_URL,
        "captured_at": NOW, "retrieved_at": NOW,
        "spread_captured_at": NOW, "total_captured_at": NOW,
        "provider_timestamp": None, "source_publication_at": MARKET_AS_OF,
        "line_type": "market_snapshot", "market_scope": "full_game",
        "label": "Sunday checkpoint", "unavailable_fields": [],
        "source_field_note": "DraftKings column on the source board. Source page update timestamp is stored separately; native sportsbook quote timestamp unavailable.",
    }
    g.setdefault("market_snapshots", []).append(snap)
    g.update({
        "market_favorite": fav, "market_spread": spread, "market_total": total,
        "away_spread_price": ap, "home_spread_price": hp, "over_price": op, "under_price": up,
        "price_provider": "DraftKings via BoydsBets", "market_as_of": MARKET_AS_OF,
        "price_timestamp": NOW,
    })
    g.setdefault("market_verification_snapshots", []).append({
        "selected_quote": copy.deepcopy(snap),
        "selection_reason": "Latest validated single-provider full-game Sunday observation selected; earlier immutable observations preserved.",
    })
    changed.append(gid)

data["updated_at"] = NOW
candidate = STAGE / "ff26-nfl-lines-2026.candidate.json"
candidate.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")

records = {
    "run_type": "sunday_6am_update", "generated_at": NOW,
    "base_file_sha256": base_sha256,
    "candidate_file": "maintenance/staging/2026-11-29-sunday/candidate-records.json",
    "result_repairs": list(FINALS), "sunday_market_snapshots": list(SUNDAY),
    "sources": [NFL_SCHEDULE, PFR_SCHEDULE, ODDS_URL,
        "https://www.nfl.com/news/nfl-week-12-injury-report-2026-season",
        "https://www.fantasypros.com/2026/11/the-primer-week-12-edition-2026-fantasy-football/"],
    "weather": {"status": "not_refreshed", "reason": "Optional Sunday context did not block independently verified results and odds."},
    "inactive_lists": {"status": "pending", "reason": "Official 90-minute inactive lists were not yet available at the 6 AM run."},
}
(STAGE / "candidate-records.json").write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n")
print(candidate)
