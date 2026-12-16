import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('function rankTeamTrends('),end=html.indexOf('function scopeTeamTrendTables(',start);
assert.ok(start>=0&&end>start);
const c={};vm.runInNewContext(html.slice(start,end),c);
const fixture=[{"id":"1","week":1,"status":"final","away":"A","home":"B","awayScore":21,"homeScore":17,"favorite":"B","spread":-3,"ats":"A","ou":"over"},{"id":"2","week":2,"status":"final","away":"A","home":"B","awayScore":20,"homeScore":17,"favorite":"A","spread":-3,"ats":"PUSH","ou":"push"},{"id":"3","week":2,"status":"final","away":"A","home":"C","awayScore":3,"homeScore":7,"favorite":"C","spread":-1,"ats":"C","ou":"under"},{"id":"4","week":3,"status":"scheduled","away":"A","home":"C","awayScore":null,"homeScore":null,"favorite":"C","spread":-1}];
const rank=(games,teams,week,mode)=>c.rankTeamTrends(games,teams,week,mode,g=>g.ats,g=>g.ou);
test('excludes scheduled games and duplicates; pushes excluded from rates',()=>{const r=rank([...fixture,fixture[0]],['A','B','C'],2,'through');assert.equal(r.finals,3);assert.equal(r.rankings.ats.find(x=>x.team==='A').pct,50);assert.equal(r.rankings.ats.find(x=>x.team==='A').p,1);assert.equal(r.rankings.dog.find(x=>x.team==='A').pct,50);});
test('week only, scope filter, and empty future weeks',()=>{assert.equal(rank(fixture,['A'],2,'week').finals,2);assert.equal(rank(fixture,['A'],3,'week').rankings.ats.length,0);assert.equal(rank(fixture,['B'],1,'through').finals,1);});
test('unknown market roles and pickem do not qualify for underdog ATS',()=>{const r=rank([{...fixture[0],favorite:null,spread:null},{...fixture[0],id:'pk',spread:0}],['A'],1,'through');assert.equal(r.rankings.dog.length,0);assert.equal(r.rankings.ats[0].pct,100);});
test('top five sorts exact percentage then sample then team',()=>{const games=Array.from({length:7},(_,i)=>({...fixture[0],id:String(i),away:'T'+i,ats:'T'+i}));games.push({...games[6],id:'extra'});const r=rank(games,games.map(g=>g.away).filter((v,i,a)=>a.indexOf(v)===i),1,'season');assert.equal(r.rankings.ats.length,5);assert.equal(r.rankings.ats[0].team,'T6');assert.equal(r.rankings.ats[1].team,'T0');});

const teamStart=html.indexOf('function teamTrendBreakdown('),teamEnd=html.indexOf('function teamTrendBreakdownHtml(',teamStart);
assert.ok(teamStart>=0&&teamEnd>teamStart);vm.runInNewContext(html.slice(teamStart,teamEnd),c);
const breakdown=(games,team,week,mode)=>c.teamTrendBreakdown(games,['A','B','C'],team,week,mode,g=>g.ats,g=>g.ou);
test('team percentages and NFL positions agree with full league ranking',()=>{const r=rank(fixture,['A','B','C'],2,'through'),b=breakdown(fixture,'A',2,'through');for(const row of b.rows){const entry=r.allRankings[row.key].find(x=>x.team==='A');assert.equal(row.pct,entry?.pct??null);assert.equal(row.position,entry?r.allRankings[row.key].indexOf(entry)+1:null);}});
test('team view reports push-only and future-week samples as unavailable',()=>{const b=breakdown(fixture,'A',2,'week');assert.equal(b.rows.find(x=>x.key==='ats').pct,0);assert.equal(b.rows.find(x=>x.key==='ats').p,1);assert.ok(breakdown(fixture,'A',3,'week').rows.every(x=>x.pct===null&&x.position===null));const p=breakdown([fixture[1]],'A',2,'week');assert.equal(p.rows.find(x=>x.key==='ats').p,1);assert.equal(p.rows.find(x=>x.key==='ats').pct,null);});

test('team trends expose missing grade coverage rather than implying a complete sample',()=>{
 const b=breakdown([...fixture,{...fixture[0],id:'ungraded',week:2,ats:null,ou:null}], 'A',2,'through');
 assert.equal(b.completedGames,4);
 assert.equal(b.rows.find(x=>x.key==='ats').w+b.rows.find(x=>x.key==='ats').l+b.rows.find(x=>x.key==='ats').p,3);
 assert.equal(b.missingAts,1);
 assert.equal(b.missingTotal,1);
});
test('team trend market role uses a matched pair, and pickem is not favorite or underdog',()=>{
 const a=html.indexOf('function teamSeasonRecord('),b=html.indexOf('function recordText(',a);
 const ctx={data:{1:[{...fixture[0],closingFavorite:'A',favorite:'B',spread:-3},{...fixture[1],favorite:'A',spread:0,closingFavorite:'A'}]},resolvedAts:g=>g.ats,resolvedTotalResult:g=>g.ou};
 vm.runInNewContext(html.slice(a,b),ctx);
 const r=ctx.teamSeasonRecord('A');
 assert.equal(r.dog.w,1);assert.equal(r.fav.w,0);assert.equal(r.dog.p+r.fav.p,0);
});
test('season view never mixes a partial closing line with a different grading snapshot',()=>{
 const ui={};ui.globalThis=ui;vm.runInNewContext(fs.readFileSync(new URL('../wto-ui-lib.js',import.meta.url),'utf8'),ui);
 const a=html.indexOf('function seasonMarketPair('),b=html.indexOf('async function loadJson(',a);
 assert.ok(a>=0&&b>a);
 vm.runInNewContext(html.slice(a,b),ui);
 const market=ui.seasonMarketPair({status:'final',away:'A',home:'B',closing_favorite:'B',closing_spread:null,closing_total:42,grading_favorite:'A',grading_spread:-3,grading_total:45});
 assert.deepEqual({...market},{favorite:'A',spread:-3,total:45});
});

test('selecting a header week refreshes the open team panel and its weekly grades',()=>{
 const teamSelect={value:'1'},period={value:'season'},panel={dataset:{team:'A',week:'1'},innerHTML:''},snapshot={innerHTML:''},back={textContent:''};
 const ctx={current:1,userSelectedWeek:false,summarySeasonMode:true,selectedGameId:'old',
  detailView:{dataset:{team:'A'},classList:{contains:()=>true},querySelector:s=>s==='.team-week-select'?teamSelect:s==='.back-btn'?back:null,querySelectorAll:()=>[]},
  document:{getElementById:id=>id==='teamTrendPeriod'?period:id==='teamTrendBreakdown'?panel:id==='teamSnapshotStats'?snapshot:null,querySelectorAll:()=>[]},
  render(){ctx.renderedWeek=ctx.current},focusTrackerSelection(){throw Error('hidden matchup list was focused')},
  renderTeamWeek(team,week){ctx.detailView.dataset.teamWeek=String(week)},
  teamTrendBreakdownHtml(team,week,mode){return team+':'+week+':'+mode},teamSnapshotHtml(team,week,mode){return team+':'+week+':'+mode},
  teamDivisionStandingsHtml:()=>'',syncTrackerWeekChips:()=>{}
 };
 const fn=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 vm.runInNewContext(fn('function choose(','let returnScroll='),ctx);
 vm.runInNewContext(fn('function changeTeamWeek(','function teamScheduleRows('),ctx);
 vm.runInNewContext(fn('function refreshTeamTrendBreakdown(','function teamSnapshotHtml('),ctx);
 ctx.choose(2);
 assert.equal(ctx.current,2);assert.equal(ctx.renderedWeek,2);assert.equal(teamSelect.value,'2');
 assert.equal(ctx.detailView.dataset.teamWeek,'2');assert.equal(panel.dataset.week,'2');
 assert.equal(period.value,'through');assert.equal(panel.innerHTML,'A:2:through');assert.equal(snapshot.innerHTML,'A:2:through');
 period.value='week';ctx.refreshTeamTrendBreakdown();assert.equal(snapshot.innerHTML,'A:2:week');ctx.changeTeamWeek('A','3');
 assert.equal(ctx.current,3);assert.equal(ctx.renderedWeek,3);assert.equal(teamSelect.value,'3');
 assert.equal(panel.innerHTML,'A:3:through');assert.equal(snapshot.innerHTML,'A:3:through');assert.equal(period.value,'through');
});

test('opening a team on a specific week can render that weekly betting period immediately',()=>{
 const ctx={esc:v=>String(v),teamTrendBreakdownHtml:(t,w,m)=>t+':'+w+':'+m};
 vm.runInNewContext(html.slice(html.indexOf('function teamTrendSectionHtml('),html.indexOf('function refreshTeamTrendBreakdown(')),ctx);
 const cumulative=ctx.teamTrendSectionHtml('A',7);assert.match(cumulative,/value="through" selected/);assert.match(cumulative,/A:7:through/);
 const weekly=ctx.teamTrendSectionHtml('A',7,'week');
 assert.match(weekly,/value="week" selected/);assert.match(weekly,/A:7:week/);
 const season=ctx.teamTrendSectionHtml('A',7,'season');
 assert.match(season,/value="season" selected/);assert.match(season,/A:7:season/);
});

test('changing a week while scope INFO is open refreshes the selected ranking period',()=>{
 const scopePeriod={value:'season'};
 const ctx={current:1,userSelectedWeek:false,summarySeasonMode:true,selectedGameId:'old',detailView:{classList:{contains:()=>true},dataset:{scope:'LEAGUE'}},document:{getElementById:()=>scopePeriod},render(){ctx.renderedWeek=ctx.current},focusTrackerSelection(){throw Error('hidden matchup list was focused')},renderScopeInfo(scope,mode){ctx.scopeView=[scope,ctx.current,mode]}};
 vm.runInNewContext(html.slice(html.indexOf('function choose('),html.indexOf('let returnScroll=')),ctx);
 ctx.choose(14);assert.equal(ctx.renderedWeek,14);assert.deepEqual(ctx.scopeView,['LEAGUE',14,'through']);
 scopePeriod.value='through';ctx.choose(7);assert.deepEqual(ctx.scopeView,['LEAGUE',7,'through']);
});

test('scope INFO period dropdown matches its rendered weekly, cumulative, or season results',()=>{
 const ctx={current:7,summarySeasonMode:false,esc:v=>String(v),scopeTeamTrendTables:(s,m)=>s+':'+m};
 vm.runInNewContext(html.slice(html.indexOf('function scopeTeamTrendsHtml('),html.indexOf('function refreshScopeTeamTrends(')),ctx);
 for(const mode of ['week','through','season']){
  const result=ctx.scopeTeamTrendsHtml('LEAGUE',mode);
  assert.match(result,new RegExp('value="'+mode+'" selected'));
  assert.match(result,new RegExp('LEAGUE:'+mode));
 }
});

test('snapshot records exclude later weeks, respect bye weeks and use the same explicit periods as rankings',()=>{
 const a=html.indexOf('function teamSeasonRecord('),b=html.indexOf('function recordText(',a);
 const ctx={data:{1:[fixture[0]],2:[fixture[1],fixture[2]],3:[fixture[3]]},resolvedAts:g=>g.ats,resolvedTotalResult:g=>g.ou};
 vm.runInNewContext(html.slice(a,b),ctx);
 const r=ctx.teamSeasonRecord('A',1,'through');
 assert.equal(r.finals,1);assert.equal(r.su.w,1);assert.equal(r.su.l,0);assert.equal(r.pf,21);
 assert.equal(r.ats.w,1);assert.equal(r.dog.w,1);assert.equal(r.totals.o,1);
 const through=ctx.teamSeasonRecord('A',3,'through');assert.equal(through.finals,3);assert.equal(through.pf,44);assert.equal(through.ats.p,1);
 const week=ctx.teamSeasonRecord('A',2,'week');assert.equal(week.finals,2);assert.equal(week.pf,23);
 const season=ctx.teamSeasonRecord('A',1,'season');assert.equal(season.finals,3);
});
