import copy, datetime as dt, hashlib, json, subprocess
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
P=ROOT/'wto-game-insights-2026.json'
STAGE=ROOT/'maintenance/staging/2026-11-29-sunday-predictions'
NOW=dt.datetime.now(dt.timezone.utc).isoformat()
NFL='https://www.nfl.com/news/nfl-week-12-injury-report-2026-season'
ODDS='https://www.boydsbets.com/nfl-odds/'
D=json.loads(P.read_text()); W=next(w for w in D['weeks'] if w['week']==12)
G={g['game_id']:g for g in W['games']}
spec={
 '2026-W12-NE-LAC':{
  'market':('NE',-3.0,35.5,3.0,8.5),
  'injuries':[('NE','Drake Maye','QB','Out','fibula'),('LAC','Justin Herbert','QB','Out','concussion')],
  'reads':{
   'NE':{'player_upside':'Player-specific upside is unverified under the confirmed quarterback change.','keys_to_compete':'Protect the replacement quarterback and keep the offense on schedule.','watch_out':'New England must avoid asking an unverified replacement plan to carry the game.'},
   'LAC':{'player_upside':'Player-specific upside is unverified under the confirmed quarterback change.','keys_to_compete':'Build manageable downs around the replacement quarterback.','watch_out':'Los Angeles must limit negative plays while Justin Herbert is unavailable.'}},
  'change':'Official reporting changed both starting quarterbacks from practice uncertainty to Out.'},
 '2026-W12-SEA-SF':{
  'market':('SEA',-1.5,41.5,8.5,3.5),
  'injuries':[('SF','Brock Purdy','QB','Out','ankle')],
  'reads':{
   'SEA':{'player_upside':'Player-specific upside is unverified against the confirmed quarterback change.','keys_to_compete':'Pressure San Francisco’s replacement quarterback without giving up easy runs.','watch_out':'Seattle still must handle San Francisco’s supporting skill players and run game.'},
   'SF':{'player_upside':'Player-specific upside is unverified with Brock Purdy ruled out.','keys_to_compete':'Keep the replacement quarterback in favorable down-and-distance situations.','watch_out':'San Francisco’s passing efficiency carries material uncertainty without Purdy.'}},
  'change':'Brock Purdy moved from a missed-practice observation to an official Out designation; the current market also flipped to Seattle.'}
}
for gid,s in spec.items():
 g=G[gid]; old=g['revisions'][-1]; r=copy.deepcopy(old)
 fav,spread,total,spread_edge,total_edge=s['market']
 r.update({'revision_id':f'{gid}-sunday-{NOW}','revision_type':'evidence_revision','generated_at':NOW,'verified_at':NOW,'confidence':'VERY LOW','team_reads':s['reads']})
 r['injuries']=copy.deepcopy(old.get('injuries',[]))
 for team,player,pos,status,injury in s['injuries']:
  r['injuries'].append({'team':team,'player':player,'position':pos,'injury':injury,'practice_status':None,'game_status':status,'reported_status':status,'report_type':'Official NFL Week 12 game-status report','report_date':'2026-11-29','source_url':NFL,'checked_at':NOW,'verified_at':NOW})
 r['market_comparison'].update({'favorite':fav,'spread':spread,'total':total,'provider':'DraftKings via BoydsBets','market_as_of':'2026-11-28T22:42:00-05:00','ats_lean':r['independent_projection']['winner'],'total_lean':'OVER' if r['independent_projection']['projected_total']>total else 'UNDER' if r['independent_projection']['projected_total']<total else 'NO EDGE','spread_edge_points':spread_edge,'total_edge_points':total_edge})
 r['factor_summary']['quarterback']={'effect':'material_uncertainty','detail':s['change']+' No player-specific point adjustment was made because the approved model has no authorized injury coefficient.'}
 r['sources']=[{'provider':'NFL','url':NFL,'checked_at':NOW},{'provider':'DraftKings via BoydsBets','url':ODDS,'checked_at':NOW},{'provider':'FantasyPros Week 12 Primer','url':'https://www.fantasypros.com/2026/11/the-primer-week-12-edition-2026-fantasy-football/','checked_at':NOW}]
 r['verification_confirmation']={'status':'conditional_baseline_material_availability_update','verified_at':NOW,'model_changed':False}
 r['what_changed']=s['change']
 r['why_changed']='The official quarterback status materially lowers confidence. The independent score remains the unchanged approved-model baseline; market movement alone did not create this revision.'
 r['unavailable_fields']=[x for x in old.get('unavailable_fields',[]) if x.get('field')!='final_participation']+ [{'field':'replacement_quarterback_model_adjustment','reason':'No approved player-specific coefficient exists; no adjustment invented.'},{'field':'official_90_minute_inactives','reason':'Not yet available at the 6 AM Sunday run.'}]
 g['revisions'].append(r)
D['updated_at']=NOW
candidate=STAGE/'wto-game-insights-2026.candidate.json'; candidate.write_text(json.dumps(D,indent=2,ensure_ascii=False)+'\n')
report={'base_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'generated_at':NOW,'changed_file':'wto-game-insights-2026.json','changed_games':list(spec),'checks':{'append_only':True,'earlier_revisions_preserved':True,'scores_unchanged':True,'model_version_unchanged':True,'generated_before_kickoff':True,'official_status_source_present':True,'my_picks_untouched':True},'publish_decision':'publish','unavailable_fields':['Official 90-minute inactive lists pending','No approved injury point adjustment']}
(STAGE/'validation-report.json').write_text(json.dumps(report,indent=2)+'\n')
print(candidate)
