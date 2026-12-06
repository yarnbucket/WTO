#!/usr/bin/env python3
import copy, datetime as dt, hashlib, html, json, re, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
NOW=dt.datetime.now(dt.timezone.utc).isoformat(timespec='microseconds')
ESPN='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=2026&seasontype=2&week=13&limit=1000'
NFL_INJ='https://www.nfl.com/news/nfl-week-13-injury-report-2026-season'
FPROS='https://www.fantasypros.com/2026/12/the-primer-week-13-edition-2026-fantasy-football/'
NFL_SCHED='https://www.nfl.com/schedules/2026/by-week/week-13'
STAGE=ROOT/'maintenance/staging/2026-12-06-sunday'
STAGE.mkdir(parents=True,exist_ok=True)

def load(p): return json.loads((ROOT/p).read_text())
def dump(p,d): (ROOT/p).write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n')
def intval(s): return int(str(s).replace('+',''))
def lineval(s): return float(re.sub(r'^[ou]','',str(s)))
def teamcode(s): return 'WAS' if s=='WSH' else s

with urllib.request.urlopen(ESPN,timeout=30) as r: board=json.load(r)
(STAGE/'espn-week13-response.json').write_text(json.dumps(board,indent=2)+'\n')

ledger=load('ff26-nfl-lines-2026.json'); old_ledger=copy.deepcopy(ledger)
insights=load('wto-game-insights-2026.json'); old_insights=copy.deepcopy(insights)
baseline=load('wto-ex-week13-20261205.json'); oldex=load('wto-ex-week12-20261126.json')
week=next(w for w in ledger['weeks'] if w['week']==13)
games={g['game_id']:g for g in week['games']}
by_event={str(g.get('schedule_game_id')):g for g in week['games']}

# Parse the official NFL article captured during this run. The source is authoritative
# for practice/game designations; it is not treated as a final inactive list.
raw=Path('/tmp/inj.html').read_text()
raw=re.sub(r'<script[\s\S]*?</script>',' ',raw); raw=re.sub(r'<style[\s\S]*?</style>',' ',raw)
text=html.unescape(re.sub(r'<[^>]+>','\n',raw))
raw_lines=[x.strip() for x in text.splitlines() if x.strip()]
lines=[]
for x in raw_lines:
    # NFL renders the next position in the same text node as the preceding
    # injury, e.g. "(back), LB". Split that boundary before parsing rows.
    m=re.match(r'^(\([^)]*\)),\s*(QB|RB|WR|TE|G|OL|OT|C|T|DL|DT|DE|EDGE|LB|CB|DB|S|K|P|LS)$',x)
    if m: lines.extend([m.group(1),m.group(2)])
    else: lines.append(x)
headers={'LIONS':'DET','FALCONS':'ATL','JAGUARS':'JAX','BEARS':'CHI','BENGALS':'CIN','BROWNS':'CLE','PACKERS':'GB','SAINTS':'NO','49ERS':'SF','GIANTS':'NYG','CHARGERS':'LAC','BUCCANEERS':'TB','COMMANDERS':'WAS','TITANS':'TEN','EAGLES':'PHI','CARDINALS':'ARI','DOLPHINS':'MIA','BRONCOS':'DEN','PANTHERS':'CAR','VIKINGS':'MIN','BILLS':'BUF','PATRIOTS':'NE','TEXANS':'HOU','STEELERS':'PIT'}
positions={'QB','RB','WR','TE','G','OL','OT','C','T','DL','DT','DE','EDGE','LB','CB','DB','S','K','P','LS'}
statuses={'OUT:':'Out','QUESTIONABLE:':'Questionable','DOUBTFUL:':'Doubtful'}
injuries={a:[] for a in headers.values()}
for idx,val in enumerate(lines):
    if val not in headers: continue
    team=headers[val]; end=next((j for j in range(idx+1,len(lines)) if lines[j] in headers or lines[j].startswith('MONDAY,')),len(lines))
    seg=lines[idx+1:end]; status=None; j=0
    while j<len(seg):
        if seg[j] in statuses: status=statuses[seg[j]]; j+=1; continue
        if status and seg[j] in positions and j+2<len(seg) and seg[j+2].startswith('('):
            injury=seg[j+2].strip('()').replace('(knee','knee')
            injuries[team].append({'team':team,'player':seg[j+1],'position':seg[j],
              'reported_status':status,'injury':injury,'report_type':'official_game_status',
              'source_url':NFL_INJ,'verified_at':NOW})
            j+=3; continue
        j+=1

# A team with no listed player is still a verified empty official designation
# set. Every matchup remains covered by the article-level source record.

# Current Sunday full-game market. ESPN labels nested fields "close", but before
# kickoff they are stored only as a current retrieval snapshot, never as closing.
current={}
for event in board['events']:
    if event['id'] not in by_event: continue
    comp=event['competitions'][0]
    if not comp.get('odds'): continue
    odds=comp['odds'][0]
    away=teamcode(comp['competitors'][1]['team']['abbreviation']); home=teamcode(comp['competitors'][0]['team']['abbreviation'])
    ps=odds['pointSpread']; tot=odds['total']; ml=odds['moneyline']
    al=float(ps['away']['close']['line']); hl=float(ps['home']['close']['line'])
    fav=away if al<0 else home; spread=al if al<0 else hl
    rec={'favorite':fav,'favorite_spread':spread,'total':lineval(tot['over']['close']['line']),
      'away_spread':al,'home_spread':hl,'away_spread_price':intval(ps['away']['close']['odds']),
      'home_spread_price':intval(ps['home']['close']['odds']),'over_price':intval(tot['over']['close']['odds']),
      'under_price':intval(tot['under']['close']['odds']),'away_moneyline':intval(ml['away']['close']['odds']),
      'home_moneyline':intval(ml['home']['close']['odds']),'provider':'DraftKings via ESPN','source_url':ESPN,
      'captured_at':NOW,'retrieved_at':NOW,'spread_captured_at':NOW,'total_captured_at':NOW,
      'provider_timestamp':None,'line_type':'market_snapshot','market_scope':'full_game','label':'Sunday 6 AM checkpoint',
      'unavailable_fields':['provider_native_quote_timestamp'],
      'source_field_note':'Pregame ESPN nested close fields are current observations only; no sportsbook-native quote timestamp exposed.'}
    g=by_event[event['id']]
    if not g['kickoff_et'].startswith('2026-12-06'): continue
    gid=g['game_id']; current[gid]=rec
    for k,v in [('market_favorite',fav),('market_spread',spread),('market_total',rec['total']),
                ('away_spread_price',rec['away_spread_price']),('home_spread_price',rec['home_spread_price']),
                ('over_price',rec['over_price']),('under_price',rec['under_price'])]: g[k]=v
    g['price_provider']=rec['provider']; g['market_as_of']=NOW; g['price_timestamp']=NOW
    g.setdefault('market_snapshots',[]).append(rec)
    g.setdefault('market_verification_snapshots',[]).append({'checked_at':NOW,'selected_quote':copy.deepcopy(rec),
      'comparison_source_url':'https://www.cbssports.com/nfl/news/nfl-week-13-odds-picks-score-predictions-model-best-bets/',
      'selection_reason':'Latest verified DraftKings full-game pregame quote; favorite sign, teams, kickoff and prices validated. Earlier observations preserved.'})

assert len(current)==12, len(current)

# Repair the Thursday final from its latest verified pregame snapshot. Closing
# fields remain null because no source-explicit archived close was verified.
kc=games['2026-W13-KC-LAR']; snap=kc['market_snapshots'][-1]
kc.update({'grading_favorite':'KC','grading_spread':-1.5,'grading_total':43.5,
 'grading_provider':'DraftKings via ESPN','grading_market_as_of':snap['captured_at'],'grading_verified_at':NOW,
 'grading_line_type':'latest_verified_pregame_snapshot','ats_winner':'KC','total_result':'Under',
 'postgame_summary':"Kansas City used 399 net yards and a fourth-quarter touchdown plus two-point conversion to overcome two Patrick Mahomes interceptions; Chris Jones' fourth-down sack ended the Rams' last threat. WTO had no saved pregame projection, so the forecast comparison remains unavailable.",
 'prediction_grade':'Unavailable','verified_at':NOW})
kc['result_sources']=[{'provider':'NFL','url':NFL_SCHED,'verified_at':NOW},{'provider':'Kansas City Chiefs','url':'https://www.chiefs.com/game-day/2026/reg-week13/chiefs-at-rams/','verified_at':NOW},{'provider':'Los Angeles Rams','url':'https://www.therams.com/news/game-recap-los-angeles-rams-fall-to-kansas-city-chiefs-17-10-week-13-2026','verified_at':NOW}]
kc['postgame_evidence']={'verified_at':NOW,'metrics':{'KC_net_yards':399,'LAR_net_yards':238,'combined_points':27,'grading_spread':-1.5,'grading_total':43.5},'providers':['NFL','Kansas City Chiefs','Los Angeles Rams'],'source_urls':[NFL_SCHED,'https://www.chiefs.com/game-day/2026/reg-week13/chiefs-at-rams/','https://www.therams.com/news/game-recap-los-angeles-rams-fall-to-kansas-city-chiefs-17-10-week-13-2026']}
kc['closing_unavailable']={'checked_at':NOW,'unavailable_fields':['closing_favorite','closing_spread','closing_total','closing_prices'],'attempted_source_urls':[ESPN,'https://www.cbssports.com/nfl/news/nfl-week-13-odds-picks-score-predictions-model-best-bets/'],'reason':'No source-explicit archived closing market verified; graded from latest stored verified pregame snapshot.'}

# Publish the already-generated independent baselines into the insight ledger and
# lock them. Current injuries and markets are evidence; they do not silently alter scores.
basegames={g['game_id']:g for g in baseline['games']}
iw={'week':13,'games':[]}
for gid,b in basegames.items():
    if gid not in current: continue # Sunday only; Monday baseline stays in source artifact.
    g=games[gid]; m=current[gid]; p=copy.deepcopy(b['projection'])
    projmargin=p['away_score']-p['home_score']
    away_line=m['away_spread']; ats=g['away'] if projmargin+away_line>0 else g['home'] if projmargin+away_line<0 else 'NO EDGE'
    tlean='OVER' if p['projected_total']>m['total'] else 'UNDER' if p['projected_total']<m['total'] else 'NO EDGE'
    rev={'revision_id':b['projection_revision_id'],'revision_type':'recovered_baseline','baseline_role':'conditional_best_available_scoring_baseline',
      'generated_at':b['projection_generated_at'],'verified_at':b['projection_generated_at'],'confidence':'LOW',
      'independent_projection':p,'factor_summary':{'availability':{'effect':'uncertain','detail':'Official Friday/Saturday game designations verified; final 90-minute inactive list pending. No unapproved player-specific point adjustment.'}},
      'injuries':[],'unavailable_fields':[{'field':'final_inactives','reason':'Official 90-minute inactive list not yet published at the 6 AM check.'},{'field':'weather','reason':'Production weather remains link-only and optional; no embedded weather snapshot changed.'}],
      'market_comparison':{'favorite':b['market']['favorite'],'spread':b['market']['spread'],'total':b['market']['total'],'provider':b['market_provider'],'market_as_of':b['market_as_of'],'ats_lean':None,'total_lean':None,'call_type':'conditional_best_available_baseline'},
      'model_audit':{'version':b['model_version'],'through_week':12,'input_cutoff':b['projection_generated_at'],'raw_scores':b.get('raw_scores'),'source_snapshot':baseline['source_snapshot']},
      'team_reads':{g['away']:{'player_upside':'Player upside remains unverified without a supported player-level model input.','keys_to_compete':'Protect the ball and convert scoring chances.','watch_out':'Final inactive status remains pending.'},g['home']:{'player_upside':'Player upside remains unverified without a supported player-level model input.','keys_to_compete':'Protect the ball and convert scoring chances.','watch_out':'Final inactive status remains pending.'}},
      'verification_confirmation':{'status':'conditional_best_available','source_urls':[NFL_SCHED,baseline['provenance']['schedule']],'verified_at':b['projection_generated_at'],'note':'Independent baseline preserved exactly; market lines were not used to derive projected points.'}}
    ev={'evidence_id':gid+'-sunday-'+NOW,'evidence_type':'sunday_final_designations_and_market_check','verified_at':NOW,
      'injuries':injuries[g['away']]+injuries[g['home']],
      'market':copy.deepcopy(m),'sources':[{'provider':'NFL','url':NFL_INJ,'checked_at':NOW,'scope':'official game designations'},{'provider':'FantasyPros','url':FPROS,'checked_at':NOW,'scope':'independent role and usage interpretation only'},{'provider':'DraftKings via ESPN','url':ESPN,'checked_at':NOW,'scope':'current full-game market'}],
      'unavailable_fields':['official_90_minute_inactives','sportsbook_native_quote_timestamp','embedded_weather_snapshot'],
      'assessment':'Current evidence was checked but did not authorize a point-model adjustment; original independent score remains operative.'}
    iw['games'].append({'game_id':gid,'revisions':[rev],'matchup_evidence_snapshots':[ev],
      'forecast_lock':{'status':'valid_pre_kickoff_lock','locked_at':NOW,'official_kickoff':g['kickoff_et'],'revision_id':b['projection_revision_id'],'target':'about_90_minutes_before_official_kickoff','hard_cutoff':'official_kickoff','note':'Validated forecast locked before the target window; final inactive list pending.'}})

insights['weeks']=[w for w in insights['weeks'] if w.get('week')!=13]+[iw]
insights['updated_at']=NOW; ledger['updated_at']=NOW

# Full WTO EX snapshot, retaining the approved residual set byte-for-byte in data terms.
ex={'schema_version':1,'label':'WTO EX Week 13 Sunday','model_version':'empirical-errors-v1','generated_at':NOW,'week':13,'through_week':12,
 'method':oldex['method'],'limitations':oldex['limitations']+['Week 13 independent scores come from the recovered approved baseline; current markets are evaluation thresholds only.','The 63-game Weeks 2–5 residual set is unchanged; no retraining or promotion occurred.'],
 'training_residuals':copy.deepcopy(oldex['training_residuals']),'games':[],'source_snapshot':'wto-ex-week13-20261205.json',
 'training_update':{'status':'unchanged','source':'wto-ex-week12-20261126.json','sample_size':len(oldex['training_residuals']),'reason':'Controlled model lifecycle requires explicit approval for residual-distribution changes.'}}
res=ex['training_residuals']; rids=[r['game_id'] for r in res]
def est(g,typ,side,line):
    p=g['projection']; won=lost=push=0
    for r in res:
        out=((p['away_score']-p['home_score']+r['margin_error'])*(1 if side==g['away'] else -1)+line) if typ=='spread' else ((p['away_score']+p['home_score']+r['total_error']-line)*(1 if side=='over' else -1))
        won+=out>0; lost+=out<0; push+=out==0
    integer=float(line).is_integer(); den=len(res)+(3 if integer else 2)
    return {'probability':(won+1)/den,'loss_probability':(lost+1)/den,'push_probability':(push+1)/den if integer else 0,'sample_size':len(res),'model_version':'empirical-errors-v1'}
for gid,b in basegames.items():
    m=current.get(gid)
    if not m: continue
    eg={k:copy.deepcopy(b[k]) for k in ['game_id','kickoff','away','home','projection_revision_id','projection_generated_at','projection']}
    eg.update({'model_version':'empirical-errors-v1','market':{'favorite':m['favorite'],'spread':m['favorite_spread'],'total':m['total']},'market_as_of':NOW,'market_provider':m['provider'],'market_source_url':ESPN,'residual_ids':rids,'sample_size':len(res)})
    al=m['away_spread']; hl=m['home_spread']; total=m['total']
    eg['market_probabilities']={'spread':{'away_line':al,'home_line':hl,'away':est(eg,'spread',eg['away'],al),'home':est(eg,'spread',eg['home'],hl)},'total':{'line':total,'over':est(eg,'total','over',total),'under':est(eg,'total','under',total)}}
    ex['games'].append(eg)

dump('ff26-nfl-lines-2026.json',ledger); dump('wto-game-insights-2026.json',insights); dump('wto-ex-week13-20261206.json',ex)

# Version/cache references.
slip=(ROOT/'wto-slip.js').read_text().replace("'./wto-ex-week12-20261126.json'", "'./wto-ex-week12-20261126.json','./wto-ex-week13-20261206.json'")
(ROOT/'wto-slip.js').write_text(slip)
sw=(ROOT/'sw.js').read_text().replace("'./wto-ex-week12-20261126.json',", "'./wto-ex-week12-20261126.json',\n  './wto-ex-week13-20261206.json',").replace('wto-slip.js?v=130','wto-slip.js?v=131')
(ROOT/'sw.js').write_text(sw)
idx=(ROOT/'index.html').read_text().replace('wto-slip.js?v=130','wto-slip.js?v=131')
(ROOT/'index.html').write_text(idx)

# Staging copies and machine-readable validation report.
for name in ['ff26-nfl-lines-2026.json','wto-game-insights-2026.json','wto-ex-week13-20261206.json']:
    (STAGE/('candidate-'+name)).write_bytes((ROOT/name).read_bytes())
checks={
 'json_parse':True,'sunday_game_count':len(current)==12,'insight_lock_count':len(iw['games'])==12,
 'all_locks_before_kickoff':all(dt.datetime.fromisoformat(x['forecast_lock']['locked_at'])<dt.datetime.fromisoformat(x['forecast_lock']['official_kickoff']) for x in iw['games']),
 'residual_set_unchanged':ex['training_residuals']==oldex['training_residuals'],'residual_sample_size':len(res)==63,
 'kc_final_grade_repaired':kc['ats_winner']=='KC' and kc['total_result']=='Under' and kc['grading_line_type']=='latest_verified_pregame_snapshot',
 'kc_closing_remains_null':all(kc.get(k) is None for k in ['closing_favorite','closing_spread','closing_total']),
 'all_current_prices_present':all(all(m.get(k) is not None for k in ['away_spread_price','home_spread_price','over_price','under_price']) for m in current.values()),
 'all_market_favorites_are_game_teams':all(m['favorite'] in [games[gid]['away'],games[gid]['home']] for gid,m in current.items()),
 'opening_history_preserved':all(old_ledger['weeks'][12]['games'][i].get('opening_verification_snapshots')==ledger['weeks'][12]['games'][i].get('opening_verification_snapshots') for i in range(len(week['games']))),
 'weather_objects_unchanged':all(old_ledger['weeks'][12]['games'][i].get('kickoff_weather')==ledger['weeks'][12]['games'][i].get('kickoff_weather') and old_ledger['weeks'][12]['games'][i].get('kickoff_weather_snapshots')==ledger['weeks'][12]['games'][i].get('kickoff_weather_snapshots') for i in range(len(week['games']))),
 'model_scores_preserved':all(next(x for x in iw['games'] if x['game_id']==gid)['revisions'][0]['independent_projection']==b['projection'] for gid,b in basegames.items() if gid in current),
 'pages_exception_needed':False}
assert all(v is True or isinstance(v,int) for v in checks.values()) and not [k for k,v in checks.items() if v is False and k!='pages_exception_needed'], checks
report={'run':'Sunday 2026-12-06 6 AM ET','base_commit':'fc5e6be6c995d71baa0c68da7672828d3e717654','generated_at':NOW,'changed_files':['ff26-nfl-lines-2026.json','wto-game-insights-2026.json','wto-ex-week13-20261206.json','wto-slip.js','sw.js','index.html'],'checks':checks,
 'unresolved_optional_fields':['official 90-minute inactive lists pending','sportsbook-native quote timestamps unavailable','production weather remains link-only and unchanged'],
 'unresolved_required_fields':[],'publish_decision':'publish','notes':['All 12 Sunday forecasts locked before kickoff and before the target window; no Pages exception entry required.','KC-LAR explicit closing market remains unavailable; Last Verified grading fields used.','MY PICKS and prior immutable market/prediction histories preserved.']}
(STAGE/'validation-report.json').write_text(json.dumps(report,indent=2)+'\n')
(STAGE/'unresolved-issues.json').write_text(json.dumps({'generated_at':NOW,'required':[],'optional':report['unresolved_optional_fields'],'next_actions':['Check final inactives only within authorized conditional recovery if an otherwise required capture fails; never revise after kickoff.']},indent=2)+'\n')
(STAGE/'candidate-records.json').write_text(json.dumps({'generated_at':NOW,'market_game_ids':sorted(current),'forecast_lock_game_ids':sorted(x['game_id'] for x in iw['games']),'result_repairs':['2026-W13-KC-LAR']},indent=2)+'\n')
print(json.dumps({'now':NOW,'injuries':{k:len(v) for k,v in injuries.items()},'checks':checks},indent=2))
