import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const s=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),fn=s.slice(s.indexOf('function teamScoringTrend'),s.indexOf('function teamTrendHtml'));
test('last-two trend excludes selected week and requires an earlier baseline',()=>{const data={1:[{week:1,away:'TB',home:'DAL',awayScore:10,status:'final',kickoff:'2026-09-01'}],2:[{week:2,away:'TB',home:'X',awayScore:20,status:'final',kickoff:'2026-09-08'}],3:[{week:3,away:'TB',home:'X',awayScore:24,status:'final',kickoff:'2026-09-15'}],4:[{week:4,away:'TB',home:'X',awayScore:25,status:'final',kickoff:'2026-09-22'}],5:[{week:5,away:'TB',home:'X',awayScore:100,status:'final',kickoff:'2026-09-29'}]};const c={data};vm.createContext(c);vm.runInContext(fn,c);assert.equal(c.teamScoringTrend('TB',5).delta,9.5);assert.equal(c.teamScoringTrend('TB',3).delta,null);assert.equal(c.teamScoringTrend('TB',5).games.length,4)});

const trendHtml= s.slice(s.indexOf('function teamTrendHtml'),s.indexOf('function scoresAndOddsMatchupUrl'));
test('scoring trend summary names the team it describes',()=>{const c={data:{},WTOUI:{scoringTrendAxis:rows=>({weekXs:rows.map((_,i)=>40+i*40),max:40,yTop:26,yBottom:176,xLeft:40,xRight:455,ticks:[]})},teamScoringTrend:()=>({games:[{week:4,id:'g',home:'JAX',away:'PHI',homeScore:20,awayScore:7}],delta:-10.5}),safeText:v=>String(v??''),latestPregameInsight:()=>null,scoringMarginPercent:()=>'-'};vm.createContext(c);vm.runInContext(trendHtml,c);assert.match(c.teamTrendHtml('PHI',5),/PHI scoring trend ↓ -10\.5 PPG/)});

function renderProjections(values){
 const games=values.map((value,i)=>({week:i+1,id:String(i),home:'LAR',away:'KC',homeScore:24,awayScore:20}));
 const c={data:{},WTOUI:{scoringTrendAxis:rows=>({weekXs:rows.map((_,i)=>40+i*40),max:40,yTop:26,yBottom:176,xLeft:40,xRight:455,ticks:[]})},teamScoringTrend:()=>({games,delta:0}),safeText:String,scoringMarginPercent:()=>'+20%',latestPregameInsight:id=>values[Number(id)]==null?null:{independent_projection:{home_score:values[Number(id)]}}};
 vm.createContext(c);vm.runInContext(trendHtml,c);return c.teamTrendHtml('LAR',13);
}
test('projection lines stop at missing saved forecasts and restart afterward',()=>{
 const html=renderProjections([21,22,null,24,25]);
 const lines=[...html.matchAll(/<polyline points="([^"]*)"[^>]*stroke="#ffffff"/g)];
 assert.equal(lines.length,2);assert.ok(lines.every(line=>line[1].split(' ').length===2));
 assert.equal((html.match(/WTO projected points/g)||[]).length,4);
 assert.match(html,/Saved pregame projections: 4 of 5 games shown/);
});
test('isolated forecasts remain dots and entirely missing histories remain explicit',()=>{
 const single=renderProjections([null,21,null]);assert.doesNotMatch(single,/<polyline[^>]*stroke="#ffffff"/);assert.equal((single.match(/WTO projected points/g)||[]).length,1);
 const empty=renderProjections([null,null]);assert.match(empty,/Saved pregame projections: 0 of 2 games shown/);assert.doesNotMatch(empty,/WTO projected points/);
});
