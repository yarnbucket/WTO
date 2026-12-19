import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import wto_stat_recovery as r

FIELDS = ("completions", "attempts", "passing_yards", "passing_tds", "passing_interceptions",
          "carries", "rushing_yards", "rushing_tds", "receptions", "receiving_yards", "receiving_tds")

def row(week, team, opponent, player, pos, **stats):
    return dict(season="2026", season_type="REG", week=str(week),
                game_id=f"2026_{week:02}_BUF_NE", team=team, opponent_team=opponent,
                player_id=player, player_display_name=player, position=pos,
                **{k: str(stats.get(k, 0)) for k in FIELDS})

def example():
    ledger = {"season": 2026, "weeks": [{"week": w, "games": [
        {"game_id": f"W{w}", "away":"BUF", "home":"NE", "status":"final",
         "away_score":20, "home_score":10}]} for w in (1, 2, 3)]}
    schedule = [dict(season="2026", game_type="REG", week=str(w), game_id=f"2026_{w:02}_BUF_NE",
                     away_team="BUF", home_team="NE", away_score="20", home_score="10")
                for w in (1, 2, 3)]
    players = [row(w, t, o, t+"QB", "QB", completions=10, attempts=20, passing_yards=100*w,
                   passing_tds=1) for w in (1, 2, 3) for t,o in (("BUF","NE"),("NE","BUF"))]
    teams = [{k:v for k,v in p.items() if k not in ("player_id","player_display_name","position")}
             for p in players]
    return ledger,schedule,players,teams

class RecoveryTests(unittest.TestCase):
    def test_excludes_future_week_and_recomputes_totals(self):
        l,s,p,t=example()
        result=r.build(l,s,p,t,2)
        self.assertEqual(result["coverage"]["games"],2)
        self.assertEqual(result["cumulative"]["LEAGUE"]["QB"][0]["stats"]["passingYards"],300)
        self.assertEqual(result["cumulative"]["LEAGUE"]["QB"][0]["stats"]["completion_pct"],50.0)
        self.assertEqual(result["weekly"]["2"]["QB"][0]["stats"]["passingYards"],200)
        self.assertEqual([x["rank"] for x in result["cumulative"]["LEAGUE"]["QB"]], [1,1])
        self.assertFalse(result["publishable"])

    def test_missing_team_or_player_fails(self):
        l,s,p,t=example()
        with self.assertRaisesRegex(ValueError,"coverage"):
            r.build(l,s,p[1:],t,2)

    def test_team_stat_mismatch_fails(self):
        l,s,p,t=example()
        t[0]["passing_yards"]="101"
        with self.assertRaisesRegex(ValueError,"reconciliation"):
            r.build(l,s,p,t,2)

    def test_final_score_mismatch_fails(self):
        l,s,p,t=example()
        s[0]["home_score"]="11"
        with self.assertRaisesRegex(ValueError,"score"):
            r.build(l,s,p,t,2)

    def test_unfinished_week_fails(self):
        l,s,p,t=example()
        l["weeks"][1]["games"][0]["status"]="scheduled"
        with self.assertRaisesRegex(ValueError,"final"):
            r.build(l,s,p,t,2)

    def test_duplicate_player_fails(self):
        l,s,p,t=example()
        with self.assertRaisesRegex(ValueError,"duplicate"):
            r.build(l,s,p+[p[0]],t,2)

    def test_identity_exact_crosswalk_and_conflicts(self):
        l,s,p,t=example()
        c=r.build(l,s,p,t,2)
        canonical={"league_position_snapshots":[{"scopes":{"LEAGUE":{"QB":[{"player":"BUFQB","player_id":"123"}]}}}],
                   "conference_position_snapshots":[]}
        ids=[{"gsis_id":"BUFQB","espn_id":"123","display_name":"BUFQB"},
             {"gsis_id":"NEQB","espn_id":"456","display_name":"NEQB"}]
        result=r.identity_review(c,ids,canonical)
        self.assertEqual((result["required"],result["mapped"],result["historical_confirmed"]),(2,2,1))
        self.assertEqual(result["status"],"crosswalk_complete")
        ids[0]["espn_id"]="999"
        self.assertEqual(r.identity_review(c,ids,canonical)["issues"][0]["reason"],"historical_espn_conflict")
        ids[0]["espn_id"]="456"
        result=r.identity_review(c,ids,canonical)
        self.assertEqual(result["mapped"],0)
        self.assertTrue(any(x["reason"]=="duplicate_espn" for x in result["issues"]))
        self.assertEqual(r.identity_review(c,[],canonical)["mapped"],0)

    def test_multi_team_splits(self):
        l,s,p,t=example()
        p[2]["player_id"]="NEQB"
        p[2]["player_display_name"]="NEQB"
        c=r.build(l,s,p,t,2)
        split=c["review"]["multi_team_splits"]["NEQB"]
        self.assertEqual({x["team"]:x["stats"]["passingYards"] for x in split},{"BUF":200,"NE":300})
        self.assertEqual(c["cumulative"]["LEAGUE"]["QB"][0]["stats"]["passingYards"],500)

    def test_digest_checks(self):
        import hashlib
        payload=b"test"
        digest="sha256:"+hashlib.sha256(payload).hexdigest()
        r.verify_bytes(payload,len(payload),digest)
        with self.assertRaisesRegex(ValueError,"digest"):
            r.verify_bytes(b"tent",len(payload),digest)

if __name__=="__main__":
    unittest.main()
