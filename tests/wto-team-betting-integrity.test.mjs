import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name,root),'utf8'));
const games=read('ff26-nfl-lines-2026.json').weeks.flatMap(w=>w.games.map(g=>({...g,week:w.week}))).filter(g=>g.status==='final');
const tracker=read('wto-team-betting-2026.json');
const html=fs.readFileSync(new URL('index.html',root),'utf8');
const c={};vm.runInNewContext(html.slice(html.indexOf('function rankTeamTrends('),html.indexOf('function scopeTeamTrendTables(')),c);
const gameView=g=>({id:g.game_id,week:g.week,status:g.status,away:g.away,home:g.home,awayScore:g.away_score,homeScore:g.home_score,favorite:g.closing_favorite??g.grading_favorite,spread:g.closing_spread??g.grading_spread,ats:g.ats_winner,ou:g.total_result});

test('all completed games with archived grading evidence are reflected in team trend coverage',()=>{
  const week14=games.filter(g=>g.week===14);
  assert.equal(week14.length,15);
  assert.equal(week14.filter(g=>[g.away,g.home,'PUSH'].includes(g.ats_winner)&&['over','under','push'].includes(g.total_result)).length,15);
  const league=c.rankTeamTrends(games.map(gameView),Object.keys(tracker.teams),14,'season',g=>g.ats,g=>g.ou);
  assert.equal(league.missingAts,0);
  assert.equal(league.missingTotal,0);
  const through=c.rankTeamTrends(games.map(gameView),Object.keys(tracker.teams),14,'through',g=>g.ats,g=>g.ou);
  assert.equal(through.records.get('PIT').ats.w,8);
  assert.equal(through.records.get('PIT').ats.l,5);
  assert.equal(through.records.get('PIT').under.w,8);
  assert.equal(through.records.get('NYG').ats.l,6);
  assert.equal(through.records.get('SF').ats.w,10);
  for(const [team,r] of league.records){
    const t=tracker.teams[team];
    assert.equal(t.final_games,games.filter(g=>g.away===team||g.home===team).length,team+' finals');
    assert.deepEqual([t.ats.wins,t.ats.losses,t.ats.pushes],[r.ats.w,r.ats.l,r.ats.p],team+' ATS');
    assert.deepEqual([t.underdog_ats.wins,t.underdog_ats.losses,t.underdog_ats.pushes],[r.dog.w,r.dog.l,r.dog.p],team+' dog ATS');
    assert.deepEqual([t.totals.overs,t.totals.unders,t.totals.pushes],[r.over.w,r.over.l,r.over.p],team+' totals');
  }
});
test('integrity CLI checks published ledger and rebuilt tracker',()=>{
  const p=spawnSync(process.execPath,['scripts/wto-team-betting-integrity.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(p.status,0,p.stderr||p.stdout);
});

test('repair prefers a matched pregame snapshot and rejects later observations',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wto-trends-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const ledger=read('ff26-nfl-lines-2026.json'),g=ledger.weeks.flatMap(w=>w.games).find(g=>g.game_id==='2026-W14-ATL-CLE');
  for(const key of Object.keys(g))if(key.startsWith('grading_')||key.startsWith('closing_'))delete g[key];
  g.ats_winner=null;g.total_result=null;
  // Use an exact spread and exact total to test grading of both pushes.
  const quote={favorite:'CLE',favorite_spread:-14,total:40,provider:'Example',source_url:'https://example.com/quote',market_scope:'full_game',line_type:'market_snapshot',captured_at:'2026-12-13T12:00:00-05:00'};
  g.market_snapshots=[quote,{...quote,favorite_spread:-1,total:30,captured_at:'2026-12-13T13:01:00-05:00'}];
  const lp=path.join(dir,'ff26-nfl-lines-2026.json'),tp=path.join(dir,'wto-team-betting-2026.json');
  fs.writeFileSync(lp,JSON.stringify(ledger));fs.writeFileSync(tp,JSON.stringify(tracker));
  const run=(...args)=>spawnSync(process.execPath,['scripts/wto-team-betting-integrity.mjs','--root',dir,...args],{cwd:root,encoding:'utf8'});
  const check=run();assert.notEqual(check.status,0);assert.match(check.stderr,/grading fields missing/);
  const repair=run('--repair');assert.equal(repair.status,0,repair.stderr);
  const result=JSON.parse(fs.readFileSync(lp)).weeks.flatMap(w=>w.games).find(g=>g.game_id==='2026-W14-ATL-CLE');
  assert.equal(result.ats_winner,'PUSH');assert.equal(result.total_result,'push');assert.equal(result.grading_spread,-14);
  assert.equal(result.grading_line_type,'latest_verified_pregame_snapshot');assert.equal(result.closing_spread,undefined);
  assert.equal(run().status,0);
  g.market_snapshots=[{...quote,captured_at:'2026-12-13T13:01:00-05:00'}];
  fs.writeFileSync(lp,JSON.stringify(ledger));
  const before=fs.readFileSync(lp,'utf8'),priorTracker=fs.readFileSync(tp,'utf8');
  const rejected=run('--repair');assert.notEqual(rejected.status,0);assert.match(rejected.stderr,/no complete attributable pre-kickoff market/);
  assert.equal(fs.readFileSync(lp,'utf8'),before);assert.equal(fs.readFileSync(tp,'utf8'),priorTracker);
});
