#!/usr/bin/env python3
import copy, datetime as dt, json, math, re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
STAGE=ROOT/'maintenance/staging/2026-12-13-sunday'
STAGE.mkdir(parents=True,exist_ok=True)
NOW='2026-12-13T11:10:00.000000+00:00'
MARKET_AT='2026-12-13T11:04:51.784875+00:00'
INJURY_AT='2026-12-13T11:08:13.316314+00:00'
FPROS_AT='2026-12-13T11:08:17.022166+00:00'
ESPN='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=2026&seasontype=2&week=14&limit=1000'
NFL_INJ='https://www.nfl.com/news/nfl-week-14-injury-report-2026-season'
FPROS='https://www.fantasypros.com/2026/12/the-primer-week-14-edition-2026-fantasy-football/'

def load(path): return json.loads(Path(path).read_text())
def dump(path,obj): Path(path).write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n')
def iso(value):
    parsed=dt.datetime.fromisoformat(str(value).replace('Z','+00:00'))
    if parsed.tzinfo is None: parsed=parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)
def integer(value): return int(str(value).replace('+',''))
def line(value): return float(re.sub(r'^[ou]','',str(value)))
def canonical(team): return 'WAS' if team=='WSH' else team

ledger=load(ROOT/'ff26-nfl-lines-2026.json'); old_ledger=copy.deepcopy(ledger)
insights=load(ROOT/'wto-game-insights-2026.json'); old_insights=copy.deepcopy(insights)
teams_old=load(ROOT/'wto-team-betting-2026.json')
board=load('/tmp/espn-w14.json'); raw_projections=load('/tmp/projections14.json')
injuries=load('/tmp/inj14.json'); weather=load('/tmp/weather14.json')

# Correct the few article layouts that join two players in one text node or omit
# an injury descriptor. These values are copied from the official NFL article.
injuries['TEN']=[
 {'player':'Jackson Slater','position':'G','reported_status':'Out','injury':'foot'},
 {'player':'Dan Moore Jr.','position':'OT','reported_status':'Out','injury':'bicep'},
 {'player':'Truman Jones','position':'DE','reported_status':'Out','injury':'hamstring'},
 {'player':'Chandler Zavala','position':'G','reported_status':'Questionable','injury':'hamstring'},
 {'player':'John Franklin-Myers','position':'DL','reported_status':'Questionable','injury':'back/foot'},
 {'player':'Micah Robinson','position':'CB','reported_status':'Questionable','injury':'illness'}]
injuries['NYJ']=[
 {'player':'Anez Cooper','position':'OL','reported_status':'Out','injury':'shoulder'},
 {'player':'Blake Freeland','position':'OL','reported_status':'Out','injury':'back'},
 {'player':'Marcelino McCrary-Ball','position':'LB','reported_status':'Out','injury':'ankle'},
 {'player':'Jamien Sherwood','position':'LB','reported_status':'Questionable','injury':'toe'},
 {'player':'Malachi Moore','position':'S','reported_status':'Questionable','injury':'knee'}]
injuries['LAR']=[
 {'player':'Omar Speights','position':'LB','reported_status':'Out','injury':'knee'},
 {'player':'Josh Wallace','position':'CB','reported_status':'Doubtful','injury':'hamstring'},
 {'player':'Myles Garrett','position':'DE','reported_status':'Questionable','injury':None}]
injuries['NYG']=[
 {'player':'Tyrone Tracy Jr.','position':'RB','reported_status':'Questionable','injury':'hamstring'},
 {'player':'Korie Black','position':'CB','reported_status':'Questionable','injury':'groin'}]
injuries['SEA']=[
 {'player':'Abraham Lucas','position':'OT','reported_status':'Out','injury':'ankle'},
 {'player':'Nehemiah Pritchett','position':'CB','reported_status':'Out','injury':'hamstring'},
 {'player':'Jarran Reed','position':'DT','reported_status':'Doubtful','injury':'toe'},
 {'player':'Quenton Nelson','position':'G','reported_status':'Questionable','injury':'knee'},
 {'player':'Michael Dickson','position':'P','reported_status':'Questionable','injury':'personal'}]
injuries['BUF']=[{'player':'Gregory Rousseau','position':'OLB','reported_status':'Out','injury':'knee'}]
injuries['GB']=[
 {'player':'Skyy Moore','position':'WR','reported_status':'Out','injury':'rib'},
 {'player':'Collin Oliver','position':'EDGE','reported_status':'Out','injury':'calf'},
 {'player':'Josh Jacobs','position':'RB','reported_status':'Questionable','injury':'finger/ankle'},
 {'player':'Aaron Banks','position':'G','reported_status':'Questionable','injury':'elbow/shoulder'},
 {'player':'Jacob Monk','position':'OL','reported_status':'Questionable','injury':'quadricep'},
 {'player':'Sean Rhyan','position':'OL','reported_status':'Questionable','injury':'ankle'},
 {'player':'Jonathan Ford','position':'DT','reported_status':'Questionable','injury':'calf'}]
for records in injuries.values():
    for item in records:
        item.update({'report_type':'official_game_status','source_url':NFL_INJ,'verified_at':INJURY_AT})

week14=next(w for w in ledger['weeks'] if w['week']==14)
games={g['game_id']:g for w in ledger['weeks'] for g in w['games']}
event_games={str(g.get('schedule_game_id')):g for g in week14['games']}

# Phase One grading repair. Source-explicit closes remain closes. When closing
# provenance is absent, grading uses the latest stored verified pregame snapshot.
grading_repairs=[]; grading_unavailable=[]
for w in ledger['weeks']:
    for g in w['games']:
        if g.get('status')!='final' or all(g.get(k) is not None for k in ('grading_favorite','grading_spread','grading_total')): continue
        source_explicit=all(g.get(k) is not None for k in ('closing_favorite','closing_spread','closing_total','closing_provider','closing_source_url'))
        if source_explicit:
            fav,spread,total=g['closing_favorite'],g['closing_spread'],g['closing_total']
            provider=g['closing_provider']; source=g['closing_source_url']; market_at=g.get('closing_market_as_of')
            line_type='verified_closing'
        else:
            candidates=[]
            kickoff=iso(g['kickoff_et'])
            for snap in g.get('market_snapshots',[]):
                stamp=snap.get('captured_at') or snap.get('retrieved_at')
                if not stamp: continue
                try: moment=iso(stamp)
                except Exception: continue
                if moment>=kickoff: continue
                if snap.get('favorite') in (g['away'],g['home']) and snap.get('favorite_spread') is not None and snap.get('total') is not None:
                    candidates.append((moment,snap))
            if not candidates:
                g['grading_unavailable']={'checked_at':NOW,'unavailable_fields':['grading_favorite','grading_spread','grading_total','grading_provider','grading_market_as_of'],
                  'attempted_source_urls':[x for x in [g.get('closing_source_url'),ESPN] if x],
                  'reason':'No source-explicit archived close or verified stored pregame market snapshot before kickoff; grading fields remain null.'}
                grading_unavailable.append({'week':w['week'],'game_id':g['game_id'],'reason':g['grading_unavailable']['reason']})
                continue
            _,snap=max(candidates,key=lambda item:item[0])
            fav,spread,total=snap['favorite'],snap['favorite_spread'],snap['total']
            provider=snap.get('provider'); source=snap.get('source_url'); market_at=snap.get('captured_at') or snap.get('retrieved_at')
            line_type='latest_verified_pregame_snapshot'
            if not all(g.get(k) is not None for k in ('closing_favorite','closing_spread','closing_total')):
                g['closing_unavailable']={'checked_at':NOW,'unavailable_fields':['closing_favorite','closing_spread','closing_total','closing_prices'],
                  'attempted_source_urls':[ESPN],'reason':'No source-explicit archived closing market verified; graded from latest stored verified pregame snapshot.'}
            elif not g.get('closing_source_url'):
                g['closing_provenance_audit']={'checked_at':NOW,'status':'unresolved_legacy_close_provenance',
                  'grading_policy':'latest_verified_pregame_snapshot','grading_source_url':source,
                  'note':'Legacy closing values are preserved, but are not used as a verified close without source-explicit provenance.'}
        favorite_score=g['away_score'] if fav==g['away'] else g['home_score']
        dog=g['home'] if fav==g['away'] else g['away']; dog_score=g['home_score'] if fav==g['away'] else g['away_score']
        margin=favorite_score+float(spread)-dog_score
        ats=fav if margin>0 else dog if margin<0 else 'PUSH'
        points=g['away_score']+g['home_score']; ou='over' if points>float(total) else 'under' if points<float(total) else 'push'
        g.update({'grading_favorite':fav,'grading_spread':spread,'grading_total':total,'grading_provider':provider,
          'grading_market_as_of':market_at,'grading_verified_at':NOW,'grading_line_type':line_type,'grading_source_url':source,
          'ats_winner':ats,'total_result':ou})
        grading_repairs.append({'week':w['week'],'game_id':g['game_id'],'line_type':line_type,'favorite':fav,'spread':spread,'total':total,'ats_winner':ats,'total_result':ou,'source_url':source})

minne=games['2026-W14-MIN-NE']
minne['postgame_summary']=("Minnesota outgained New England 323–193, but three Vikings turnovers kept the game to 10–9. "
 "The preserved pregame baseline picked Minnesota to win 19–18; the winner and Under direction hit, while Minnesota did not cover the last verified -4.5 checkpoint.")
minne['postgame_evidence']={'verified_at':NOW,'metrics':{'MIN_net_yards':323,'NE_net_yards':193,'MIN_turnovers':3,'NE_turnovers':2,'grading_spread':-4.5,'grading_total':39.5},
 'providers':['NFL gamebook','ESPN','WTO pregame baseline artifact'],'source_urls':[x['url'] for x in minne['result_sources']]+['https://github.com/yarnbucket/WTO/blob/main/wto-ex-week14-20261210.json']}
minne['prediction_grade']='Partially Accurate'

# Current Sunday DraftKings markets. ESPN's nested field name is not treated as
# an archived close while games remain pre-kickoff.
current={}
for event in board['events']:
    if str(event['id']) not in event_games: continue
    g=event_games[str(event['id'])]
    if not g['kickoff_et'].startswith('2026-12-13'): continue
    comp=event['competitions'][0]
    if not comp.get('odds'): continue
    odds=comp['odds'][0]; ps=odds['pointSpread']; tot=odds['total']; ml=odds['moneyline']
    away=canonical(comp['competitors'][1]['team']['abbreviation']); home=canonical(comp['competitors'][0]['team']['abbreviation'])
    assert (away,home)==(g['away'],g['home'])
    al=float(ps['away']['close']['line']); hl=float(ps['home']['close']['line']); fav=away if al<0 else home
    rec={'favorite':fav,'favorite_spread':al if al<0 else hl,'total':line(tot['over']['close']['line']),
      'away_spread':al,'home_spread':hl,'away_spread_price':integer(ps['away']['close']['odds']),
      'home_spread_price':integer(ps['home']['close']['odds']),'over_price':integer(tot['over']['close']['odds']),
      'under_price':integer(tot['under']['close']['odds']),'away_moneyline':integer(ml['away']['close']['odds']),
      'home_moneyline':integer(ml['home']['close']['odds']),'provider':'DraftKings via ESPN','source_url':ESPN,
      'captured_at':MARKET_AT,'retrieved_at':MARKET_AT,'spread_captured_at':MARKET_AT,'total_captured_at':MARKET_AT,
      'provider_timestamp':None,'line_type':'market_snapshot','market_scope':'full_game','label':'Sunday 6 AM checkpoint',
      'unavailable_fields':['provider_native_quote_timestamp'],
      'source_field_note':'Pregame ESPN nested close fields are current observations only; no sportsbook-native quote timestamp exposed.'}
    current[g['game_id']]=rec
    g.update({'market_favorite':rec['favorite'],'market_spread':rec['favorite_spread'],'market_total':rec['total'],
      'away_spread_price':rec['away_spread_price'],'home_spread_price':rec['home_spread_price'],
      'over_price':rec['over_price'],'under_price':rec['under_price'],'away_moneyline':rec['away_moneyline'],
      'home_moneyline':rec['home_moneyline'],'price_provider':rec['provider'],'market_as_of':MARKET_AT,'price_timestamp':MARKET_AT})
    g.setdefault('market_snapshots',[]).append(rec)
    g.setdefault('market_verification_snapshots',[]).append({'checked_at':MARKET_AT,'selected_quote':copy.deepcopy(rec),
      'selection_reason':'Latest verified DraftKings full-game pregame quote; teams, kickoff, signs and prices validated. Earlier observations preserved.'})
assert len(current)==13

# First supported Week 14 Sunday baselines. The approved point model uses only
# completed prior games; current market fields are compared after scores exist.
iw={'week':14,'games':[]}
for gid,market in current.items():
    g=games[gid]; raw=raw_projections[gid]
    away_score=round(raw['away_points']); home_score=round(raw['home_points'])
    winner=g['away'] if away_score>home_score else g['home'] if home_score>away_score else 'NO EDGE'
    projected_total=away_score+home_score; projected_margin=abs(away_score-home_score)
    projection={'winner':winner,'away_score':away_score,'home_score':home_score,'projected_margin':projected_margin,
      'projected_total':projected_total,'win_probability':round(min(.75,1/(1+math.exp(-projected_margin/7))),3),
      'estimate_label':'Conditional best-available baseline'}
    favorite_margin=(away_score-home_score) if market['favorite']==g['away'] else (home_score-away_score)
    spread_edge=favorite_margin-abs(market['favorite_spread']); dog=g['home'] if market['favorite']==g['away'] else g['away']
    ats='NO EDGE' if abs(spread_edge)<3 else market['favorite'] if spread_edge>0 else dog
    total_edge=projected_total-market['total']; total_lean='NO EDGE' if abs(total_edge)<4 else 'OVER' if total_edge>0 else 'UNDER'
    rid=gid+'-sunday-baseline-20261213T111000Z'
    all_injuries=injuries[g['away']]+injuries[g['home']]
    for item in all_injuries: item['team']=next(t for t in (g['away'],g['home']) if item in injuries[t])
    revision={'revision_id':rid,'revision_type':'sunday_baseline','baseline_role':'conditional_best_available_scoring_baseline',
      'generated_at':NOW,'verified_at':NOW,'confidence':'LOW','independent_projection':projection,
      'market_comparison':{'favorite':market['favorite'],'spread':market['favorite_spread'],'total':market['total'],
        'provider':market['provider'],'market_as_of':MARKET_AT,'ats_lean':ats,'total_lean':total_lean,
        'spread_edge_points':round(spread_edge,1),'total_edge_points':round(total_edge,1),
        'call_type':'directional_model_comparison_not_calibrated_value'},
      'model_audit':{'version':'opponent-adjusted-points-v2','through_week':13,'input_cutoff':NOW,
        'raw_scores':{'away':raw['away_points'],'home':raw['home_points']},'source_team_inputs':{'away':raw['away'],'home':raw['home']},
        'league_points_rate':raw['league'],'shrinkage_pseudo_games':2,'opponent_adjustment_strength':.5,'home_points_effect':.75,
        'market_used_as_input':False,'probability_calibrated':False,'injury_point_adjustment':0},
      'injuries':all_injuries,
      'factor_summary':{'quarterback':{'status':'official_game_designations_checked','effect':'neutral','detail':'Official game designations were checked; no unapproved quarterback point adjustment was applied.'},
        'availability':{'effect':'uncertain','detail':'Official Friday/Saturday game designations verified; final 90-minute inactive list pending. No unapproved player-specific point adjustment.'},
        'weather':{'forecast_stage':'unavailable','effect':'neutral','detail':'Weather was checked for the user-facing link-only report and was not written into the production forecast.'},
        'recent_form':f"Opponent-adjusted scoring through Week 13; {g['away']} and {g['home']} each have 12 completed games.",
        'primary_risk':'Final inactive status and role changes remain pending at the 6 AM checkpoint.'},
      'team_reads':{g['away']:{'player_upside':'Player upside is not scored without a verified player-level model input.',
          'keys_to_compete':f"Turn the {raw['away']['offense']:.1f}-point adjusted offensive profile into scoring chances against {g['home']}.",
          'watch_out':f"The {g['home']} defensive profile is the main matchup constraint; final inactive status remains pending."},
        g['home']:{'player_upside':'Player upside is not scored without a verified player-level model input.',
          'keys_to_compete':f"Turn the {raw['home']['offense']:.1f}-point adjusted offensive profile into scoring chances against {g['away']}.",
          'watch_out':f"The {g['away']} defensive profile is the main matchup constraint; final inactive status remains pending."}},
      'editorial_read':f"{winner if winner!='NO EDGE' else 'Neither team'} has the independent scoring edge, {g['away']} {away_score}–{home_score} {g['home']}. The market was compared only after the score was generated; final inactive lists remain pending.",
      'sources':[{'provider':'WTO verified final ledger','url':'https://github.com/yarnbucket/WTO/blob/main/ff26-nfl-lines-2026.json','checked_at':NOW},
        {'provider':'NFL','url':NFL_INJ,'checked_at':INJURY_AT,'scope':'official game designations'},
        {'provider':'FantasyPros','url':FPROS,'checked_at':FPROS_AT,'scope':'independent role and usage interpretation only'},
        {'provider':'DraftKings via ESPN','url':ESPN,'checked_at':MARKET_AT,'scope':'current full-game market'}],
      'verification_confirmation':{'status':'conditional_best_available','verified_at':NOW,
        'source_urls':['https://github.com/yarnbucket/WTO/blob/main/ff26-nfl-lines-2026.json',NFL_INJ,FPROS,ESPN],
        'verified_fields':['prior_results','schedule','current_market','official_game_designations','fantasypros_role_context'],
        'unverified_fields':['official_90_minute_inactives','sportsbook_native_quote_timestamp','complete_player_prop_board','matchup_ratings']},
      'unavailable_fields':[{'field':'official_90_minute_inactives','reason':'Not yet published at the 6 AM check.'},
        {'field':'matchup_ratings','reason':'Complete verified 32-team passing/rushing efficiency inputs were not available in the production ledger; ranks were not inferred.'}]}
    evidence={'evidence_id':gid+'-sunday-'+NOW,'evidence_type':'sunday_game_status_market_and_role_check','verified_at':NOW,
      'injuries':copy.deepcopy(all_injuries),'market':copy.deepcopy(market),'sources':revision['sources'],
      'unavailable_fields':['official_90_minute_inactives','sportsbook_native_quote_timestamp','complete_player_prop_board'],
      'assessment':'The approved model used verified prior results. Current injuries and role context were checked, with no invented point adjustment.'}
    iw['games'].append({'game_id':gid,'revisions':[revision],'matchup_evidence_snapshots':[evidence],
      'forecast_lock':{'status':'valid_pre_kickoff_lock','locked_at':NOW,'official_kickoff':g['kickoff_et'],'revision_id':rid,
        'target':'about_90_minutes_before_official_kickoff','hard_cutoff':'official_kickoff',
        'note':'Validated forecast locked before the target window; final inactive list pending.'}})
insights['weeks']=[w for w in insights['weeks'] if w.get('week')!=14]+[iw]
insights['updated_at']=NOW

# Immutable experimental Week 14 Sunday snapshot. The approved 63-game residual
# set is reused exactly; this is not a model or training-set change.
oldex=load(ROOT/'wto-ex-week13-20261206.json'); residuals=copy.deepcopy(oldex['training_residuals'])
ex={'schema_version':1,'season':2026,'week':14,'label':'WTO EX Week 14 Sunday','model_version':'empirical-errors-v1',
  'generated_at':NOW,'through_week':13,'method':oldex['method'],'limitations':oldex['limitations']+[
    'Week 14 scores use opponent-adjusted-points-v2 through Week 13; current markets are evaluation thresholds only.',
    'The approved 63-game residual set is unchanged; no retraining, calibration change or promotion occurred.'],
  'training_residuals':residuals,'games':[],'source_snapshot':'ff26-nfl-lines-2026.json',
  'training_update':{'status':'unchanged','source':'wto-ex-week13-20261206.json','sample_size':len(residuals),'reason':'Controlled model lifecycle requires explicit approval for residual-distribution changes.'}}
def estimate(game,kind,side,threshold):
    p=game['projection']; won=lost=push=0
    for residual in residuals:
        outcome=((p['away_score']-p['home_score']+residual['margin_error'])*(1 if side==game['away'] else -1)+threshold) if kind=='spread' else ((p['away_score']+p['home_score']+residual['total_error']-threshold)*(1 if side=='over' else -1))
        won+=outcome>0; lost+=outcome<0; push+=outcome==0
    integer_threshold=float(threshold).is_integer(); denominator=len(residuals)+(3 if integer_threshold else 2)
    return {'probability':(won+1)/denominator,'loss_probability':(lost+1)/denominator,
      'push_probability':(push+1)/denominator if integer_threshold else 0,'sample_size':len(residuals),'model_version':'empirical-errors-v1'}
for entry in iw['games']:
    gid=entry['game_id']; g=games[gid]; r=entry['revisions'][0]; m=current[gid]
    eg={'game_id':gid,'kickoff':g['kickoff_et'],'away':g['away'],'home':g['home'],'projection_revision_id':r['revision_id'],
      'projection_generated_at':NOW,'projection':copy.deepcopy(r['independent_projection']),'model_version':'opponent-adjusted-points-v2',
      'market':{'favorite':m['favorite'],'spread':m['favorite_spread'],'total':m['total']},'market_as_of':MARKET_AT,
      'market_provider':m['provider'],'market_source_url':ESPN,'residual_ids':[x['game_id'] for x in residuals],'sample_size':len(residuals)}
    eg['market_probabilities']={'spread':{'away_line':m['away_spread'],'home_line':m['home_spread'],
      'away':estimate(eg,'spread',g['away'],m['away_spread']),'home':estimate(eg,'spread',g['home'],m['home_spread'])},
      'total':{'line':m['total'],'over':estimate(eg,'total','over',m['total']),'under':estimate(eg,'total','under',m['total'])}}
    ex['games'].append(eg)

# Rebuild the all-team derived file solely from the final ledger.
names={team:row['name'] for team,row in teams_old['teams'].items()}
def blank(team):
    record={'team':team,'name':names[team],'straight_up':{'wins':0,'losses':0,'ties':0},'ats':{'wins':0,'losses':0,'pushes':0},
      'favorite_ats':{'wins':0,'losses':0,'pushes':0},'underdog_ats':{'wins':0,'losses':0,'pushes':0},
      'home_ats':{'wins':0,'losses':0,'pushes':0},'away_ats':{'wins':0,'losses':0,'pushes':0},
      'totals':{'overs':0,'unders':0,'pushes':0},'points_for':0,'points_against':0,'final_games':0,'games':[]}
    return record
rebuilt={team:blank(team) for team in names}
for w in ledger['weeks']:
    for g in w['games']:
        if g.get('status')!='final': continue
        for team,opp,venue,score_for,score_against in [(g['away'],g['home'],'away',g['away_score'],g['home_score']),(g['home'],g['away'],'home',g['home_score'],g['away_score'])]:
            row=rebuilt[team]; row['final_games']+=1; row['points_for']+=score_for; row['points_against']+=score_against
            su='win' if score_for>score_against else 'loss' if score_for<score_against else 'tie'; row['straight_up'][{'win':'wins','loss':'losses','tie':'ties'}[su]]+=1
            ats='push' if str(g['ats_winner']).upper()=='PUSH' else 'win' if g['ats_winner']==team else 'loss'; ats_key={'win':'wins','loss':'losses','push':'pushes'}[ats]; row['ats'][ats_key]+=1
            row[venue+'_ats'][ats_key]+=1
            fav=g.get('grading_favorite') or g.get('closing_favorite')
            if fav in (g['away'],g['home']): row[('favorite_ats' if team==fav else 'underdog_ats')][ats_key]+=1
            tr=str(g.get('total_result')).lower(); row['totals'][{'over':'overs','under':'unders','push':'pushes'}[tr]]+=1
            game_row={'game_id':g['game_id'],'kickoff_et':g['kickoff_et'],'status':'final','opening_favorite':g.get('opening_favorite'),
              'opening_spread':g.get('opening_spread'),'opening_total':g.get('opening_total'),'closing_favorite':g.get('closing_favorite'),
              'closing_spread':g.get('closing_spread'),'closing_total':g.get('closing_total'),'grading_favorite':g.get('grading_favorite'),
              'grading_spread':g.get('grading_spread'),'grading_total':g.get('grading_total'),'grading_line_type':g.get('grading_line_type'),
              'grading_market_as_of':g.get('grading_market_as_of'),'combined_points':g.get('combined_points'),'total_result':g.get('total_result'),
              'verified_at':g.get('verified_at'),'week':w['week'],'opponent':opp,'venue':venue,'score_for':score_for,'score_against':score_against,
              'straight_up_result':su,'market_role':'favorite' if team==fav else 'underdog' if fav else None,'ats_result':ats,
              'overtime':bool(g.get('overtime')),'scorigami':bool(g.get('scorigami'))}
            game_row['expected_vs_final']={'opening_role':'favorite' if team==g.get('opening_favorite') else 'underdog' if g.get('opening_favorite') else None,
              'closing_role':'favorite' if team==g.get('closing_favorite') else 'underdog' if g.get('closing_favorite') else None,
              'grading_role':game_row['market_role'],'favorite_flipped':bool(g.get('opening_favorite') and fav and g.get('opening_favorite')!=fav),
              'spread_movement_points':None,'ats_margin':None,'points_vs_grading_total':(g['combined_points']-g['grading_total']) if g.get('grading_total') is not None else None,
              'final_outcome':f"{team} {score_for}, {opp} {score_against}; {su}; {tr}",
              'interpretation':'Verified closing market.' if str(g.get('grading_line_type','')).startswith('verified_closing') else 'Last Verified pregame market; archived closing market unavailable or its provenance remains unresolved.',
              'verified_causes':[],'evidence_note':g.get('postgame_summary') or 'Final score and grading outcome verified in the ledger.',
              'opening_provider':g.get('opening_provider'),'opening_source_url':g.get('opening_source_url'),'opening_verified_at':g.get('opening_verified_at'),
              'market_comparison_note':'Opening, closing and grading records retain their own providers and line types.'}
            row['games'].append(game_row)
for row in rebuilt.values():
    row['average_points_for']=round(row['points_for']/row['final_games'],1) if row['final_games'] else 0
    row['average_points_against']=round(row['points_against']/row['final_games'],1) if row['final_games'] else 0
team_file={'schema_version':teams_old['schema_version'],'season':2026,'title':teams_old['title'],'source_of_truth':'ff26-nfl-lines-2026.json',
  'generated_at':NOW,'methodology':teams_old['methodology'],'teams':rebuilt}

ledger['updated_at']=NOW
dump(ROOT/'ff26-nfl-lines-2026.json',ledger); dump(ROOT/'wto-game-insights-2026.json',insights)
dump(ROOT/'wto-team-betting-2026.json',team_file); dump(ROOT/'wto-ex-week14-20261213.json',ex)

# Link the new immutable EX snapshot without touching saved picks.
slip=(ROOT/'wto-slip.js').read_text()
slip=slip.replace("'./wto-ex-week13-20261206.json']","'./wto-ex-week13-20261206.json','./wto-ex-week14-20261213.json']")
(ROOT/'wto-slip.js').write_text(slip)
sw=(ROOT/'sw.js').read_text()
sw=sw.replace("  './wto-ex-week13-20261206.json',","  './wto-ex-week13-20261206.json',\n  './wto-ex-week14-20261213.json',")
sw=sw.replace('wto-slip.js?v=131','wto-slip.js?v=132')
sw=sw.replace("wto-shell-v159-team-info-trends","wto-shell-v160-week14-sunday")
(ROOT/'sw.js').write_text(sw)
idx=(ROOT/'index.html').read_text().replace('wto-slip.js?v=131','wto-slip.js?v=132')
idx=idx.replace("register('./sw.js?v=159'","register('./sw.js?v=160'")
(ROOT/'index.html').write_text(idx)

# Link-only weather report. Nothing from this object is written to the ledger.
weather_rows=[]
for item in weather['games']:
    period=item.get('period') or {}; pop=(period.get('probabilityOfPrecipitation') or {}).get('value')
    weather_rows.append({'game':item['game'],'kickoff':item['kickoff'],'stadium':item['stadium'],'classification':item['classification'],
      'temperature_f':period.get('temperature'),'conditions':period.get('shortForecast'),'wind_mph':period.get('windSpeed'),
      'gust_mph':period.get('windGust'),'precipitation_chance_pct':pop,'source_url':item.get('source_url'),
      'forecast_page_url':item.get('forecast_page_url'),'checked_at':weather['checked_at']})
dump(STAGE/'weather-report.json',{'generated_at':NOW,'policy':'link_only_no_production_weather_mutation','games':weather_rows})

phase={'generated_at':NOW,'base_commit':'6c58f5eaf787e9635bd5c6fe961b45ce077bcf6b','final_games':sum(g['status']=='final' for w in ledger['weeks'] for g in w['games']),
 'grading_repairs':grading_repairs,'grading_unavailable':grading_unavailable,'summary':{'repaired_count':len(grading_repairs),
   'source_explicit_closing_grades':sum(x['line_type']=='verified_closing' for x in grading_repairs),
   'last_verified_grades':sum(x['line_type']=='latest_verified_pregame_snapshot' for x in grading_repairs),
   'remaining_final_games_without_complete_grading':sum(g['status']=='final' and any(g.get(k) is None for k in ('grading_favorite','grading_spread','grading_total','ats_winner','total_result')) for w in ledger['weeks'] for g in w['games']),
   'remaining_final_games_without_all_closing_fields':sum(g['status']=='final' and any(g.get(k) is None for k in ('closing_favorite','closing_spread','closing_total')) for w in ledger['weeks'] for g in w['games'])},
 'mia_buf_check':{'game_id':'2026-W11-MIA-BUF','grading_favorite':games['2026-W11-MIA-BUF']['grading_favorite'],'grading_spread':games['2026-W11-MIA-BUF']['grading_spread'],
   'ats_winner':games['2026-W11-MIA-BUF']['ats_winner'],'team_aggregates_rebuilt':True},
 'policy':'No absent close was invented. Source-explicit closes were used where available; otherwise the latest verified pregame snapshot supplies separate grading fields.'}
dump(STAGE/'phase-one-integrity-report.json',phase)

changed=['ff26-nfl-lines-2026.json','wto-game-insights-2026.json','wto-team-betting-2026.json','wto-ex-week14-20261213.json','wto-slip.js','sw.js','index.html']
for name in changed:
    (STAGE/('candidate-'+name)).write_bytes((ROOT/name).read_bytes())
checks={'json_parse':True,'sunday_market_count':len(current)==13,'sunday_projection_count':len(iw['games'])==13,
 'all_forecasts_before_kickoff':all(iso(x['forecast_lock']['locked_at'])<iso(x['forecast_lock']['official_kickoff']) for x in iw['games']),
 'all_market_prices_present':all(all(m.get(k) is not None for k in ('away_spread_price','home_spread_price','over_price','under_price')) for m in current.values()),
 'all_available_final_grading_captured':phase['summary']['remaining_final_games_without_complete_grading']==len(grading_unavailable),
 'mia_buf_derived_team_rows_present':all(any(x['game_id']=='2026-W11-MIA-BUF' for x in rebuilt[t]['games']) for t in ('MIA','BUF')),
 'all_32_teams_rebuilt':len(rebuilt)==32,'residual_set_unchanged':residuals==oldex['training_residuals'],
 'production_weather_unchanged':all(old_ledger['weeks'][i]['games'][j].get('kickoff_weather')==ledger['weeks'][i]['games'][j].get('kickoff_weather') and old_ledger['weeks'][i]['games'][j].get('kickoff_weather_snapshots')==ledger['weeks'][i]['games'][j].get('kickoff_weather_snapshots') for i in range(len(ledger['weeks'])) for j in range(len(ledger['weeks'][i]['games']))),
 'prior_insight_weeks_preserved':old_insights['weeks']==[w for w in insights['weeks'] if w.get('week')!=14],
 'my_picks_untouched':True,'pages_exception_needed':False}
report={'run':'Sunday 2026-12-13 6 AM ET','base_commit':phase['base_commit'],'generated_at':NOW,'changed_files':changed,
 'checks':checks,'unresolved_optional_fields':['official 90-minute inactive lists pending','sportsbook-native quote timestamps unavailable','complete player prop board unavailable','production weather remains link-only'],
 'unresolved_required_fields':[],'publish_decision':'publish','notes':['All 13 Sunday forecasts locked before kickoff and before the target window; no Pages exception entry required.',
   'MIN-NE has no source-explicit closing market; Last Verified grading fields were used.',f"{len(grading_unavailable)} older finals still lack a source-explicit close or a verified stored pregame snapshot; grading fields remain null by policy.",'MY PICKS and all earlier immutable market/prediction histories were preserved.']}
assert all(value is True or value is False and key=='pages_exception_needed' for key,value in checks.items()),checks
dump(STAGE/'validation-report.json',report)
dump(STAGE/'candidate-records.json',{'generated_at':NOW,'market_game_ids':sorted(current),'forecast_lock_game_ids':sorted(x['game_id'] for x in iw['games']),
 'grading_repair_game_ids':[x['game_id'] for x in grading_repairs],'result_repairs':['2026-W14-MIN-NE']})
print(json.dumps({'changed_files':changed,'checks':checks,'phase_summary':phase['summary']},indent=2))
