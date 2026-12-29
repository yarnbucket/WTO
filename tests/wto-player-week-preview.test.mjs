import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
const page = read('index.html'), history=JSON.parse(read('wto-player-leaders-2026.json'));
function setup(throughWeek=15){
  const stats=structuredClone(history);
  for(const key of ['snapshots','league_position_snapshots','conference_position_snapshots']){
    stats[key]=stats[key].filter(s=>s.through_week<=throughWeek);
  }
  const data={16:Array.from({length:16},(_,i)=>({id:'game'+i,status:i===15?'scheduled':'final',awayScore:i===15?null:i,homeScore:i===15?null:14}))};
  const source=stats.league_position_snapshots.find(s=>s.through_week===15),last=stats.conference_position_snapshots.find(s=>s.through_week===15);
  const week=stats.snapshots.find(s=>s.through_week===15);
  const preview={...structuredClone(source),week:16,completed_through_week:15,status:'in_progress',week_games:16,week_finals:data[16].slice(0,15).map(g=>[g.id,g.awayScore,g.homeScore]),
    pending:[{id:'game15',away:'NYG',home:'DET'}],leaders:week.scopes,scopes:{...structuredClone(source.scopes),...structuredClone(last.scopes)}};
  preview.scopes.LEAGUE.QB[0].player='Preview QB';
  const ctx={data,playerLeaderSnapshots:stats.snapshots,positionLeaderSnapshots:stats.conference_position_snapshots,leaguePositionLeaderSnapshots:stats.league_position_snapshots,playerWeekPreview:preview};
  for(const fn of ['playerPreviewFor','playerWeekNote','playerScopeLeaders','normalizeTopPlayer','esc','conferenceTopPlayersHtml']){
    const at=page.indexOf('function '+fn+'(');assert.ok(at>=0,fn);
    const src=page.slice(at,page.indexOf('\nfunction ',at));
    vm.runInNewContext(src,ctx);
  }
  return ctx;
}
test('League and both conferences use matching partial coverage, preserve history and exclude later games',()=>{
  const ctx=setup();
  for(const id of ['LEAGUE','CONFERENCE_AFC','CONFERENCE_NFC']){
    const result=ctx.playerScopeLeaders(id,16);assert.match(ctx.playerWeekNote(result.preview),/Week 16 in progress.*15 of 16 games final/);
    const table=ctx.conferenceTopPlayersHtml(id,16);
    assert.match(table,/Season totals.*NYG at DET pending/);
    assert.equal((table.match(/<tbody>/g)||[]).length,4);
    for (const w of [14,15]){assert.equal(ctx.playerScopeLeaders(id,w).week,w);assert.match(ctx.conferenceTopPlayersHtml(id,w),new RegExp('through Week '+w));}
  }
  assert.match(ctx.conferenceTopPlayersHtml('LEAGUE',16),/Preview QB/);
  assert.doesNotMatch(ctx.conferenceTopPlayersHtml('LEAGUE',15),/Preview QB/);
});
test('A missing row, corrected score, ID mismatch or last final invalidates provisional totals',()=>{
  for(const change of [a=>a.data[16][15].status='final',a=>a.data[16][1].homeScore++,a=>a.data[16][7].id='other',a=>a.playerWeekPreview.scopes.LEAGUE.WR.pop(),a=>a.playerWeekPreview=null]){
    const ctx=setup();change(ctx);
    assert.equal(ctx.playerScopeLeaders('LEAGUE',16).week,15);
    assert.match(ctx.conferenceTopPlayersHtml('LEAGUE',16),/through Week 15/);
  }
});
test('A completed snapshot supersedes the partial entry',()=>{
 const ctx=setup(16);
 for(const scope of ['LEAGUE','CONFERENCE_AFC','CONFERENCE_NFC']){
  assert.equal(ctx.playerScopeLeaders(scope,16).preview,undefined);
  const table=ctx.conferenceTopPlayersHtml(scope,16);
  assert.match(table,/through Week 16/);
  assert.equal((table.match(/<tbody>/g)||[]).length,4);
  assert.equal((table.match(/<tr>/g)||[]).length,24);
  assert.doesNotMatch(table,/Preview QB|pending/);
 }
});
