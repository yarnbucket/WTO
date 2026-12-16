// Read-only integrity check by default. --repair stages a complete ledger/tracker
// pair after recovering missing grades solely from stored pre-kickoff evidence.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

const validScore=n=>Number.isInteger(n)&&n>=0;
const number=n=>typeof n==='number'&&Number.isFinite(n);
const validPair=(g,f,s,t)=>([g.away,g.home].includes(f)||s===0)&&number(s)&&s<=0&&number(t)&&t>0;
const stamp=s=>typeof s==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
const role=(team,f,s)=>s===0?'pickem':team===f?'favorite':f?'underdog':null;
const fail=(g,why)=>{throw Error(g.game_id+': '+why)};
function selectedMarket(g){
  // Preserve the established season trend benchmark. Existing recorded closing
  // pairs have not all been independently reconciled; do not overwrite them.
  if(validPair(g,g.closing_favorite,g.closing_spread,g.closing_total))
    return {favorite:g.closing_favorite,spread:g.closing_spread,total:g.closing_total,basis:'recorded_closing'};
  if(validPair(g,g.grading_favorite,g.grading_spread,g.grading_total))
    return {favorite:g.grading_favorite,spread:g.grading_spread,total:g.grading_total,basis:'last_verified'};
  return null;
}
function latestSnapshot(g){
  const kickoff=stamp(g.kickoff_et);
  const candidates=(g.market_snapshots||[]).filter(s=>{
    const moment=stamp(s.captured_at??s.retrieved_at);
    return Number.isFinite(moment)&&moment<kickoff&&s.market_scope==='full_game'&&s.line_type==='market_snapshot'
      &&typeof s.provider==='string'&&s.provider.trim()&&/^https:\/\//.test(s.source_url||'')
      &&validPair(g,s.favorite,s.favorite_spread,s.total)
      &&['spread_captured_at','total_captured_at','retrieved_at'].every(k=>!s[k]||(Number.isFinite(stamp(s[k]))&&stamp(s[k])<kickoff))
      &&(!s.provider_timestamp||(Number.isFinite(stamp(s.provider_timestamp))&&stamp(s.provider_timestamp)<kickoff));
  }).sort((a,b)=>stamp(b.captured_at??b.retrieved_at)-stamp(a.captured_at??a.retrieved_at));
  return candidates[0]??null;
}
function outcome(g,m){
  const margin=g.away_score-g.home_score+(m.spread===0?0:m.favorite===g.away?m.spread:-m.spread);
  const combined=g.away_score+g.home_score;
  return {ats:margin===0?'PUSH':margin>0?g.away:g.home,total:combined===m.total?'push':combined>m.total?'over':'under',combined};
}
function auditLedger(ledger,repair,now){
  const seen=new Set(),rows=[],repairs=[];
  for(const w of ledger.weeks){
    for(const g of w.games){
      if(!g.game_id||seen.has(g.game_id))fail(g,'duplicate or missing game ID');
      seen.add(g.game_id);
      if(g.status!=='final')continue;
      if(!validScore(g.away_score)||!validScore(g.home_score)||g.away===g.home)fail(g,'invalid final scores or teams');
      let m=selectedMarket(g),recoveredMarket=false;
      if(!m){
        const s=latestSnapshot(g);
        if(!s)fail(g,'no complete attributable pre-kickoff market; leave ungraded and investigate');
        if(!repair)fail(g,'market snapshot available but grading fields missing (run --repair on staged candidate)');
        Object.assign(g,{grading_favorite:s.favorite,grading_spread:s.favorite_spread,grading_total:s.total,
          grading_provider:s.provider,grading_market_as_of:s.captured_at??s.retrieved_at,grading_verified_at:now,
          grading_line_type:'latest_verified_pregame_snapshot',grading_source_url:s.source_url});
        m=selectedMarket(g);recoveredMarket=true;
      }
      if(m.basis==='last_verified'){
        if(!g.grading_provider||!/^https:\/\//.test(g.grading_source_url||'')||!(stamp(g.grading_market_as_of)<stamp(g.kickoff_et)))fail(g,'grading fallback lacks provider, source or pre-kickoff timestamp');
      }
      const o=outcome(g,m);
      if(g.combined_points!==null&&g.combined_points!==undefined&&g.combined_points!==o.combined)fail(g,'combined points conflict with final score');
      const absent=g.ats_winner==null||g.total_result==null;
      if((g.ats_winner!=null&&g.ats_winner!==o.ats)||(g.total_result!=null&&g.total_result!==o.total))fail(g,'stored grade disagrees with selected market; source audit required');
      if(absent||recoveredMarket){
        if(!repair)fail(g,'final missing ATS or total grade');
        g.ats_winner=o.ats;g.total_result=o.total;
        if(g.combined_points==null)g.combined_points=o.combined;
        repairs.push({game_id:g.game_id,week:w.week,favorite:m.favorite,spread:m.spread,total:m.total,ats:o.ats,ou:o.total,basis:m.basis,source:g.grading_source_url??g.closing_source_url??null,market_as_of:g.grading_market_as_of??g.closing_market_as_of??null});
      }
      rows.push({week:w.week,g,m,o});
    }
  }
  return {rows,repairs};
}
const atsRecord=()=>({wins:0,losses:0,pushes:0});
function rebuildTracker(old,rows,now){
  const result=structuredClone(old),teams={};
  for(const [team,r] of Object.entries(old.teams)){
    teams[team]={...r,straight_up:{wins:0,losses:0,ties:0},ats:atsRecord(),favorite_ats:atsRecord(),underdog_ats:atsRecord(),home_ats:atsRecord(),away_ats:atsRecord(),totals:{overs:0,unders:0,pushes:0},points_for:0,points_against:0,final_games:0,games:[]};
  }
  if(Object.keys(teams).length!==32)throw Error('expected 32 NFL teams');
  const prior=new Map(Object.entries(old.teams).flatMap(([t,r])=>r.games.map(g=>[t+':'+g.game_id,g])));
  for(const {week,g,m,o} of rows){
    for(const team of [g.away,g.home]){
      const t=teams[team];if(!t)fail(g,'unknown team '+team);
      const venue=team===g.home?'home':'away',opp=team===g.home?g.away:g.home,own=venue==='home'?g.home_score:g.away_score,other=venue==='home'?g.away_score:g.home_score;
      const su=own>other?'win':own<other?'loss':'tie',ats=o.ats==='PUSH'?'push':o.ats===team?'win':'loss',key={win:'wins',loss:'losses',push:'pushes'}[ats],marketRole=role(team,m.favorite,m.spread);
      t.final_games++;t.points_for+=own;t.points_against+=other;t.straight_up[{win:'wins',loss:'losses',tie:'ties'}[su]]++;
      t.ats[key]++;t[venue+'_ats'][key]++;
      if(marketRole==='favorite'||marketRole==='underdog')t[marketRole+'_ats'][key]++;
      t.totals[{over:'overs',under:'unders',push:'pushes'}[o.total]]++;
      const prev=prior.get(team+':'+g.game_id);
      // Preserve all prior game evidence and commentary, including original
      // pregame grading provenance. The trend market role follows the same
      // matched pair as the trend outcome, independently of forecast history.
      const gameRow={...prev,game_id:g.game_id,kickoff_et:g.kickoff_et,status:'final',
        opening_favorite:g.opening_favorite??null,opening_spread:g.opening_spread??null,opening_total:g.opening_total??null,
        closing_favorite:g.closing_favorite??null,closing_spread:g.closing_spread??null,closing_total:g.closing_total??null,
        grading_favorite:g.grading_favorite??null,grading_spread:g.grading_spread??null,grading_total:g.grading_total??null,
        grading_line_type:g.grading_line_type??null,grading_market_as_of:g.grading_market_as_of??null,
        combined_points:o.combined,total_result:o.total,verified_at:g.verified_at??null,week,opponent:opp,venue,score_for:own,score_against:other,
        straight_up_result:su,market_role:marketRole,ats_result:ats,overtime:prev?.overtime??Boolean(g.went_to_overtime??g.overtime),scorigami:prev?.scorigami??Boolean(g.scorigami)};
      if(!prev){
        gameRow.expected_vs_final={opening_role:role(team,g.opening_favorite,g.opening_spread),closing_role:role(team,g.closing_favorite,g.closing_spread),
          grading_role:role(team,g.grading_favorite,g.grading_spread),favorite_flipped:Boolean(g.opening_favorite&&m.favorite&&g.opening_favorite!==m.favorite),
          spread_movement_points:null,ats_margin:null,points_vs_grading_total:g.grading_total==null?null:o.combined-g.grading_total,
          final_outcome:team+' '+own+', '+opp+' '+other+'; '+su+'; '+o.total,
          interpretation:m.basis==='last_verified'?'Last Verified pregame market; confirmed closing market unavailable.':'Recorded closing market; historical source audit remains in progress.',
          verified_causes:[],evidence_note:'Final score and betting grade derived from the season ledger.',
          opening_provider:g.opening_provider??null,opening_source_url:g.opening_source_url??null,opening_verified_at:g.opening_verified_at??null,
          market_comparison_note:'Opening, closing and grading records retain their own providers and line types.'};
      }
      t.games.push(gameRow);
    }
  }
  for(const t of Object.values(teams)){
    t.average_points_for=t.final_games?Math.round(t.points_for/t.final_games*10)/10:0;
    t.average_points_against=t.final_games?Math.round(t.points_against/t.final_games*10)/10:0;
  }
  result.teams=teams;result.generated_at=now;
  result.methodology={...result.methodology,ats:'Grade against the same complete recorded closing pair or last verified pregame snapshot as INFO. Favorite spreads are negative; pushes excluded from percentages; pick’em games excluded from favorite/underdog splits.',unavailable_policy:'Use the recorded closing pair first (historical provenance audit remains in progress); otherwise grade against a verified pre-kickoff snapshot and label it Last Verified, never Closing.'};
  return result;
}
const repair=process.argv.includes('--repair');
const root=process.argv.includes('--root')?path.resolve(process.argv[process.argv.indexOf('--root')+1]):fileURLToPath(new URL('../',import.meta.url));
const ledgerPath=path.join(root,'ff26-nfl-lines-2026.json'),trackerPath=path.join(root,'wto-team-betting-2026.json');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),write=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');
try{
  const ledger=read(ledgerPath),old=read(trackerPath),now=new Date().toISOString();
  const {rows,repairs}=auditLedger(ledger,repair,now);
  const tracker=rebuildTracker(old,rows,repair?now:old.generated_at);
  if(repair){
    if(repairs.length){ledger.updated_at=now;write(ledgerPath,ledger);}
    write(trackerPath,tracker);
  }else if(!isDeepStrictEqual(old,tracker))throw Error('Team tracker differs from the ledger. Run --repair on a staged candidate and review the diff.');
  console.log(JSON.stringify({status:'pass',final_games:rows.length,ats_and_total_graded:rows.length,team_games:rows.length*2,teams:Object.keys(tracker.teams).length,recovered:repairs},null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
