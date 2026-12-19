"""Read-only WTO statistics recovery: verified input coverage, review-only artifact."""
import argparse
import csv
import hashlib
import io
import json
import re
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

SEASON = 2026
REPO = "https://github.com/nflverse/nflverse-data/releases/download"
API = "https://api.github.com/repos/nflverse/nflverse-data/releases/tags"
ASSETS = {"players": ("stats_player", f"stats_player_week_{SEASON}.csv"),
          "teams": ("stats_team", f"stats_team_week_{SEASON}.csv"),
          "schedule": ("schedules", "games.csv"),
          "identity": ("players", "players.csv")}
STATS = ("completions", "attempts", "passing_yards", "passing_tds", "passing_interceptions",
         "carries", "rushing_yards", "rushing_tds", "receptions", "receiving_yards", "receiving_tds")
POS = ("QB", "RB", "WR", "TE")
DIVISIONS = {"AFC_EAST":"BUF MIA NE NYJ", "AFC_NORTH":"BAL CIN CLE PIT",
             "AFC_SOUTH":"HOU IND JAX TEN", "AFC_WEST":"DEN KC LAC LV",
             "NFC_EAST":"DAL NYG PHI WAS", "NFC_NORTH":"CHI DET GB MIN",
             "NFC_SOUTH":"ATL CAR NO TB", "NFC_WEST":"ARI LAR SEA SF"}
TEAM_DIV = {t:d for d, teams in DIVISIONS.items() for t in teams.split()}

def normalize(team):
    return {"LA":"LAR","JAC":"JAX","WSH":"WAS"}.get(team, team)

def verify_bytes(payload, size, digest):
    if len(payload) != size:
        raise ValueError("asset byte size mismatch")
    if not isinstance(digest,str) or digest != "sha256:"+hashlib.sha256(payload).hexdigest():
        raise ValueError("asset digest missing or mismatch")

def get(url, limit):
    req=urllib.request.Request(url, headers={"User-Agent":"WTO-stat-recovery","Accept":"application/json" if url.startswith(API) else "*/*"})
    with urllib.request.urlopen(req, timeout=90) as response:
        data=response.read(limit+1)
    if len(data)>limit:
        raise ValueError("download size exceeds limit")
    return data

def download(tag,name):
    # GitHub's release assets API is paginated; select exactly one known filename.
    meta=json.loads(get(f"{API}/{tag}", 25_000_000))
    matches=[a for a in meta["assets"] if a["name"]==name]
    if len(matches)!=1:
        raise ValueError(f"expected one release asset: {name}")
    a=matches[0]
    url=f"{REPO}/{tag}/{name}"
    if a["browser_download_url"] != url or not 0<a["size"]<=50_000_000:
        raise ValueError(f"unexpected asset metadata: {name}")
    raw=get(url,a["size"])
    verify_bytes(raw,a["size"],a.get("digest"))
    rows=list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
    if not rows:
        raise ValueError(f"empty CSV: {name}")
    return rows,{"url":url,"asset_id":a["id"],"bytes":a["size"],"digest":a["digest"],
                 "updated_at":a["updated_at"],"retrieved_at":datetime.now(timezone.utc).isoformat()}

def selected(row, cutoff, type_field):
    return row["season"]==str(SEASON) and row[type_field]=="REG" and 1<=int(row["week"])<=cutoff

def counts(row):
    out={}
    for k in STATS:
        # Missing columns or individual values are never silently replaced by zeros.
        v=row.get(k)
        if v is None or not re.fullmatch(r"-?\d+",str(v)):
            raise ValueError(f"invalid/missing count {k}: {row.get('game_id')} {row.get('team')}")
        out[k]=int(v)
    return out

def zero():
    return dict.fromkeys(STATS,0)

def add(dst, src):
    for k in STATS:
        dst[k]+=src[k]

def ratio(n,d):
    return round(n/d,1) if d else None

def metrics(position,x):
    if position=="QB":
        return {"passingYards":x["passing_yards"],"passingTouchdowns":x["passing_tds"],
                "interceptions":x["passing_interceptions"],"completions":x["completions"],
                "passingAttempts":x["attempts"],"completion_pct":ratio(100*x["completions"],x["attempts"])}
    if position=="RB":
        return {"rushingYards":x["rushing_yards"],"rushingAttempts":x["carries"],
                "rushingTouchdowns":x["rushing_tds"],"yards_per_carry":ratio(x["rushing_yards"],x["carries"])}
    return {"receivingYards":x["receiving_yards"],"receptions":x["receptions"],"receivingTouchdowns":x["receiving_tds"]}

def rank(rows):
    out={}
    for pos in POS:
        key={"QB":"passingYards","RB":"rushingYards","WR":"receivingYards","TE":"receivingYards"}[pos]
        xs=[{**{k:v for k,v in a.items() if k!="counts"},"stats":metrics(pos,a["counts"])}
            for a in rows if a["position"]==pos]
        xs.sort(key=lambda x:(-x["stats"][key],x["player"].casefold(),x["player_id"]))
        prior=None
        for i,x in enumerate(xs):
            value=x["stats"][key]
            x["rank"]=rank_value if value==prior else i+1
            rank_value=x["rank"]
            prior=value
        out[pos]=xs[:5]
    return out

def identity_review(candidate, identities, canonical):
    """Crosswalk exact GSIS keys; do not rewrite candidate or historical IDs."""
    ranks = [x for scope in candidate["cumulative"].values() for rows in scope.values() for x in rows]
    ranks += [x for week in candidate["weekly"].values() for rows in week.values() for x in rows]
    needed = defaultdict(set)
    for row in ranks:
        needed[row["player_id"]].add(row["player"])
    lookup = defaultdict(list)
    for row in identities:
        if row.get("gsis_id") in needed:
            lookup[row["gsis_id"]].append(row)
    history = defaultdict(set)
    for kind in ("league_position_snapshots", "conference_position_snapshots"):
        for snapshot in canonical[kind]:
            for scope in snapshot["scopes"].values():
                for rows in scope.values():
                    for row in rows:
                        history[row["player"]].add(str(row["player_id"]))
    mapping, issues, inverse = {}, [], defaultdict(list)
    for pid, names in sorted(needed.items()):
        matches = lookup[pid]
        if len(matches) != 1:
            issues.append({"gsis_id":pid,"reason":"missing_or_ambiguous_gsis","matches":len(matches)})
            continue
        row = matches[0]
        espn = str(row.get("espn_id",""))
        if not re.fullmatch(r"[1-9]\d*", espn):
            issues.append({"gsis_id":pid,"reason":"missing_or_invalid_espn","value":espn})
            continue
        inverse[espn].append(pid)
        known = set().union(*(history[n] for n in names))
        if known and known != {espn}:
            issues.append({"gsis_id":pid,"reason":"historical_espn_conflict","historical":sorted(known),"source":espn})
            continue
        display = row.get("display_name","")
        mapping[pid] = {"espn_id":espn,"candidate_names":sorted(names),"source_display_name":display,
                        "historical_confirmed":bool(known),"name_review":display not in names}
    for espn, pids in inverse.items():
        if len(pids)>1:
            issues.append({"espn_id":espn,"reason":"duplicate_espn","gsis_ids":pids})
            for pid in pids: mapping.pop(pid,None)
    return {"required":len(needed),"mapped":len(mapping),"historical_confirmed":sum(x["historical_confirmed"] for x in mapping.values()),
            "mapping":mapping,"issues":issues,"name_review":[pid for pid,x in mapping.items() if x["name_review"]],
            "status":"crosswalk_complete" if not issues and len(mapping)==len(needed) else "review_required"}


def build(ledger,schedule,players,team_stats,cutoff):
    if ledger["season"]!=SEASON or not 1<=cutoff<=18:
        raise ValueError("invalid season/week")
    weeks={w["week"]:w for w in ledger["weeks"] if w["week"]<=cutoff}
    if set(weeks)!=set(range(1,cutoff+1)):
        raise ValueError("ledger week coverage gap")
    expected={}
    for week,w in weeks.items():
        if not w["games"]:
            raise ValueError("empty ledger week")
        for g in w["games"]:
            if g["status"]!="final" or not isinstance(g["away_score"],int) or not isinstance(g["home_score"],int):
                raise ValueError(f"non-final game: {g['game_id']}")
            k=(week,normalize(g["away"]),normalize(g["home"]))
            if k in expected:
                raise ValueError("duplicate ledger game")
            expected[k]=g
    observed={}
    valid_sides={}
    for s in schedule:
        if not selected(s,cutoff,"game_type"):
            continue
        k=(int(s["week"]),normalize(s["away_team"]),normalize(s["home_team"]))
        if k in observed or k not in expected:
            raise ValueError(f"schedule coverage mismatch: {k}")
        g=expected[k]
        if (int(s["away_score"]),int(s["home_score"]))!=(g["away_score"],g["home_score"]):
            raise ValueError(f"schedule score mismatch: {g['game_id']}")
        observed[k]=s["game_id"]
        for a,b in ((k[1],k[2]),(k[2],k[1])):
            side=(s["game_id"],a)
            if side in valid_sides or a not in TEAM_DIV:
                raise ValueError("duplicate or invalid game side")
            valid_sides[side]=(k[0],b,g["game_id"])
    if set(expected)!=set(observed):
        raise ValueError("schedule coverage missing games")
    def side_for(r):
        side=(r["game_id"],normalize(r["team"]))
        if side not in valid_sides or valid_sides[side][:2]!=(int(r["week"]),normalize(r["opponent_team"])):
            raise ValueError(f"player/team game coverage mismatch: {side}")
        return side
    totals={}
    for t in team_stats:
        if selected(t,cutoff,"season_type"):
            k=side_for(t)
            if k in totals: raise ValueError(f"duplicate team row {k}")
            totals[k]=counts(t)
    if set(totals)!=set(valid_sides):
        raise ValueError("team coverage mismatch")
    individual={}
    player_sums=defaultdict(zero)
    for p in players:
        if not selected(p,cutoff,"season_type"):
            continue
        side=side_for(p)
        pid=p["player_id"]
        if not pid or pid=="NA":
            raise ValueError("missing player ID")
        k=(*side,pid)
        if k in individual: raise ValueError(f"duplicate player row {k}")
        x=counts(p)
        add(player_sums[side],x)
        position=p["position"]
        if not position or position=="NA":
            if any(x.values()): raise ValueError(f"unknown position for offensive stats {pid}")
        individual[k]=(p,x)
    if set(player_sums)!=set(valid_sides):
        raise ValueError("player coverage missing game sides")
    mismatches=[(side,k,player_sums[side][k],totals[side][k]) for side in totals for k in STATS
                if player_sums[side][k]!=totals[side][k]]
    if mismatches:
        raise ValueError("player/team reconciliation mismatch: "+str(mismatches[:20]))
    grouped=defaultdict(dict)
    weekly=defaultdict(list)
    assignments=defaultdict(set)
    team_splits=defaultdict(zero)
    for (gid,team,pid),(p,x) in sorted(individual.items(),key=lambda item:int(item[1][0]["week"])):
        week,_,wto_gid=valid_sides[(gid,team)]
        pos=p["position"]
        if pos not in POS: continue
        if not p["player_display_name"]: raise ValueError("missing player name")
        div=TEAM_DIV[team]
        assignments[pid].add((team,pos))
        add(team_splits[(pid,team,pos)],x)
        entry={"player_id":pid,"id_namespace":"nflverse","player":p["player_display_name"],
               "team":team,"position":pos,"counts":x}
        weekly[week].append({**entry,"game_id":wto_gid})
        for scope in ("LEAGUE","CONFERENCE_"+div[:3],"DIVISION_"+div):
            key=(pid,pos)
            a=grouped[scope].setdefault(key,{**entry,"counts":zero(),"teams":[]})
            add(a["counts"],x)
            if team not in a["teams"]: a["teams"].append(team)
            a["team"]=team
    cumulative={scope:rank(list(entries.values())) for scope,entries in sorted(grouped.items())}
    return {"season":SEASON,"through_week":cutoff,"publishable":False,
            "status":"source_reconciled_candidate_requires_official_review",
            "coverage":{"games":len(expected),"game_sides":len(valid_sides),"player_rows":len(individual)},
            "review":{"official_nfl_verification":"pending","identity_mapping":"nflverse IDs; verify before canonical publication",
                      "multi_team_or_position_players":{pid:sorted(a) for pid,a in assignments.items() if len(a)>1},
                      "multi_team_splits":{pid:[{"team":team,"position":pos,"stats":metrics(pos,team_splits[(pid,team,pos)])}
                          for team,pos in sorted(a)] for pid,a in assignments.items() if len(a)>1},
                      "incomplete_top_fives":[f"{s}:{p}" for s,v in cumulative.items() for p,rs in v.items() if len(rs)<5]},
            "cumulative":cumulative,"weekly":{str(w):rank(rs) for w,rs in sorted(weekly.items())}}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--week",type=int,required=True)
    parser.add_argument("--ledger",type=Path,default=Path("ff26-nfl-lines-2026.json"))
    parser.add_argument("--output-dir",type=Path,required=True)
    a=parser.parse_args()
    # Only write under an external, fresh directory; never touch canonical files.
    a.output_dir.mkdir(parents=True,exist_ok=False)
    report={"status":"blocked","publishable":False,"through_week":a.week,"sources":{}}
    try:
        raw=a.ledger.read_bytes()
        report["ledger_sha256"]=hashlib.sha256(raw).hexdigest()
        data={}
        for label,(tag,name) in ASSETS.items():
            data[label],report["sources"][label]=download(tag,name)
        candidate=build(json.loads(raw),data["schedule"],data["players"],data["teams"],a.week)
        candidate["identity_crosswalk"]=identity_review(candidate,data["identity"],json.loads(Path("wto-player-leaders-2026.json").read_text()))
        candidate["review"]["identity_mapping"]=candidate["identity_crosswalk"]["status"]
        report["identity_summary"]={k:v for k,v in candidate["identity_crosswalk"].items() if k!="mapping"}
        candidate["sources"]=report["sources"]
        candidate["ledger_sha256"]=report["ledger_sha256"]
        (a.output_dir/"statistical-candidate.json").write_text(json.dumps(candidate,indent=2)+"\n")
        report.update(status=candidate["status"],coverage=candidate["coverage"],review=candidate["review"])
    except Exception as e:
        report["error"]=str(e)
        raise
    finally:
        (a.output_dir/"validation-report.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__=="__main__":
    main()
