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

test('each of 18 weeks and cumulative periods reconcile independently for all 32 teams',()=>{
  const teams=Object.keys(tracker.teams),views=games.map(gameView),metrics=['ats','dog','over','under'];
  const blank=()=>Object.fromEntries(metrics.map(k=>[k,[0,0,0]]));
  for(let week=1;week<=18;week++)for(const mode of ['week','through']){
    const eligible=games.filter(g=>mode==='week'?g.week===week:g.week<=week);
    const expected=Object.fromEntries(teams.map(t=>[t,{games:0,records:blank()}]));
    for(const g of eligible){
      const close=g.closing_favorite!=null&&g.closing_spread!=null&&g.closing_total!=null;
      const [fav,spread,total]=close?[g.closing_favorite,g.closing_spread,g.closing_total]:[g.grading_favorite,g.grading_spread,g.grading_total];
      for(const [team,own,other] of [[g.away,g.away_score,g.home_score],[g.home,g.home_score,g.away_score]]){
        const r=expected[team];r.games++;
        const margin=own-other+(team===fav?spread:-spread);
        const ats=margin>0?0:margin<0?1:2,points=own+other-total;
        r.records.ats[ats]++;if(spread<0&&team!==fav)r.records.dog[ats]++;
        r.records.over[points>0?0:points<0?1:2]++;r.records.under[points<0?0:points>0?1:2]++;
      }
    }
    const actual=c.rankTeamTrends(views,teams,week,mode,g=>g.ats,g=>g.ou);
    assert.equal(actual.finals,eligible.length,mode+' Week '+week);
    assert.equal(actual.missingAts,0);assert.equal(actual.missingTotal,0);
    for(const t of teams){
      const expectedTeam=expected[t],actualTeam=actual.records.get(t);
      assert.equal(actualTeam.finals,expectedTeam.games,t+' '+mode+' W'+week);
      for(const k of metrics){
        const r=actualTeam[k],rec=expectedTeam.records[k];
        assert.deepEqual([r.w,r.l,r.p],rec,t+' '+mode+' W'+week+' '+k);
        const rate=rec[0]+rec[1]?100*rec[0]/(rec[0]+rec[1]):null;
        const ranked=actual.allRankings[k].find(x=>x.team===t);
        assert.equal(ranked?.pct??null,rate,t+' '+mode+' W'+week+' '+k+' percentage');
      }
    }
  }
});

test('snapshot totals and cumulative trend records match for every team at every selected week',()=>{
  const views=games.map(gameView),teams=Object.keys(tracker.teams);
  const ctx={data:{all:views},resolvedAts:g=>g.ats,resolvedTotalResult:g=>g.ou};
  vm.runInNewContext(html.slice(html.indexOf('function teamSeasonRecord('),html.indexOf('function recordText(')),ctx);
  for(let week=1;week<=18;week++)for(const mode of ['through','week','season']){
    const rank=c.rankTeamTrends(views,teams,week,mode,g=>g.ats,g=>g.ou);
    for(const team of teams){
      const label=team+' '+mode+' W'+week;
      const eligible=games.filter(g=>(g.away===team||g.home===team)&&(mode==='season'||(mode==='week'?g.week===week:g.week<=week)));
      const expected={w:0,l:0,t:0,pf:0,pa:0,fav:[0,0,0]};
      for(const g of eligible){
        const home=team===g.home,own=home?g.home_score:g.away_score,opp=home?g.away_score:g.home_score;
        expected[own>opp?'w':own<opp?'l':'t']++;expected.pf+=own;expected.pa+=opp;
        const close=g.closing_favorite!=null&&g.closing_spread!=null&&g.closing_total!=null;
        const fav=close?g.closing_favorite:g.grading_favorite,spread=close?g.closing_spread:g.grading_spread;
        if(fav===team&&spread<0){const margin=own-opp+spread;expected.fav[margin>0?0:margin<0?1:2]++;}
      }
      const r=ctx.teamSeasonRecord(team,week,mode),trend=rank.records.get(team);
      assert.equal(r.finals,eligible.length,label+' completed games');
      assert.deepEqual([r.su.w,r.su.l,r.su.t,r.pf,r.pa],[expected.w,expected.l,expected.t,expected.pf,expected.pa],label+' SU and scores');
      assert.deepEqual([r.fav.w,r.fav.l,r.fav.p],expected.fav,label+' favorite ATS');
      assert.deepEqual([r.ats.w,r.ats.l,r.ats.p,r.dog.w,r.dog.l,r.dog.p,r.totals.o,r.totals.u,r.totals.p],[trend.ats.w,trend.ats.l,trend.ats.p,trend.dog.w,trend.dog.l,trend.dog.p,trend.over.w,trend.under.w,trend.over.p],label+' matching snapshot and trends');
    }
  }
});
