import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html = read('index.html');
const themeCode = html.slice(html.indexOf('function setWtoTheme('), html.indexOf('function loadHomeBackground('));

function install(saved) {
  const storage = new Map();
  if (saved) storage.set('wto-visual-theme', saved);
  const context = {
    document: {body: {dataset: {}}, querySelectorAll: () => []},
    localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    cancelWtoChristmasReturn() {}, summaryScreen: {classList: {contains: () => true}}
  };
  vm.runInNewContext(themeCode, context);
  const reload = () => {
    context.restoreWtoTheme();
    return context.document.body.dataset.theme;
  };
  return {reload, select: context.setWtoTheme};
}

test('New Year replaces the old Christmas default only once and respects later choices', () => {
  for (const saved of [null, 'christmas', 'invalid']) {
    const app = install(saved);
    assert.equal(app.reload(), 'newyear');
    app.select('christmas');
    assert.equal(app.reload(), 'christmas');
    app.select('newyear');
    assert.equal(app.reload(), 'newyear');
  }
  for (const saved of ['classic', 'vintage', 'halloween']) {
    assert.equal(install(saved).reload(), saved);
  }
});

test('New Year scene is decorative, hides the jets, and keeps the existing football', () => {
  const css = read('wto-new-year.css');
  assert.match(html, /data-theme-choice="newyear"/);
  assert.match(html, /class="ny-scene" aria-hidden="true"/);
  assert.match(html, /id="spiralFootball"/);
  assert.match(css, /body\[data-theme="newyear"\] \.summary-head :is\(\.wto-flyover,\.wto-letter-impacts\)[^{]+\{display:none\}/);
  assert.match(css, /prefers-reduced-motion:no-preference/);
  assert.doesNotMatch(css, /\.spiral-/);
});

test('the installed app caches the complete stadium animation locally', () => {
  const sw = read('sw.js');
  const css = read('wto-new-year.css');
  for (const asset of ['wto-new-year.css','wto-new-year.js','wto-new-year-stadium.jpg','wto-goodyear-blimp.webp']) {
    assert.ok((html + css).includes('./' + asset), asset);
    assert.ok(sw.includes("'./" + asset + "'"), asset);
    assert.ok(fs.statSync(new URL('../' + asset, import.meta.url)).size > 0);
  }
});

function recordShow(steps = 320) {
  // Record the canvas paths, not the data that defines the launch positions.
  let tick, line, trails, sparks;
  const gradient = {addColorStop() {}};
  const flight = {naturalWidth:540}, passes = [];
  let x, y, sx, sy;
  const ctx = {
    clearRect() { trails = []; sparks = []; },
    moveTo(x, y) { line = {x, y}; },
    quadraticCurveTo(cx, cy, endX, endY) { trails.push({...line, endX, endY}); },
    setTransform() {}, save() {}, restore() {}, rotate() {}, ellipse() {}, fill() {},
    translate(tx, ty) { x=tx; y=ty; sx=sy=1; },
    scale(ax, ay) { sx*=ax; sy*=ay; },
    drawImage(image, ...args) {
      if (image !== flight) return;
      if (args.length === 4) passes.push({x, y, width:sx*args[2], height:sy*args[3]});
      else assert.ok(sx > 0, 'the decal reads left to right on the return pass');
    },
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    beginPath() {}, lineTo() {}, stroke() {},
    fillRect(x, y, w, h) {
      if (this.fillStyle === '#fff5bd' && w === h && w < 3) {
        sparks.push({x:x+w/2, y:y+h/2, size:w, light:this.globalAlpha});
      }
    }
  };
  const scene = {classList: {toggle() {}}, querySelector: name => name === '.ny-flight' ? flight : {getContext: () => ctx}};
  const head = {querySelector: () => scene}, screen = {classList: {contains: () => false}};
  const document = {
    body: {dataset: {theme: 'newyear'}}, addEventListener() {},
    getElementById: id => ({summaryHead: head, summaryScreen: screen})[id]
  };
  vm.runInNewContext(read('wto-new-year.js'), {
    document, window: {}, matchMedia: () => ({matches:false, addEventListener() {}}),
    MutationObserver: class {observe() {}},
    requestAnimationFrame(fn) { tick = fn; return 1; },
  });
  const frames = [], showers = [];
  for (let i = 0; i <= steps; i++) {
    tick(1000 + i * 50);
    frames.push(trails);
    showers.push(sparks);
  }
  return {frames, showers, passes};
}

const {frames, showers} = recordShow();

test('gold trails lift in crossing pairs on both rails, clear, and repeat', () => {
  const pixels = frame => frame.map(t => Object.values(t).map(Math.round));
  assert.deepEqual(pixels(frames[0]), pixels(frames[320]));
  assert.notDeepEqual(pixels(frames[0]), pixels(frames[160]), 'roof volleys must not restart with the eight-second aerial loop');
  for (const left of [true, false]) {
    // The canvas uses the original roof photo coordinates while drawing jets.
    const banks = frames.map(f => f.filter(t => (t.x < 339) === left));
    assert.ok(banks.some(bank => !bank.length), 'each roof clears between volleys');
    const bases = new Set();
    for (const bank of banks) for (const t of bank) {
      assert.ok(t.endY < t.y);
      if (t.y >= 200 && Number.isInteger(t.x)) bases.add(t.x);
    }
    assert.ok(bases.size >= 9, 'separate launch points across each roof');
    assert.ok(banks.some(bank => bank.some(a => bank.some(b =>
      a.x < b.x && a.endX > b.endX && a.y-a.endY > 50 && b.y-b.endY > 50
    ))), 'neighbouring jets cross on the way up');
  }
});

test('individual gold sparks rise from each roof, twinkle and fade before repeating', () => {
  const positions = bank => bank.map(s => [s.x, s.y, s.light].map(n => Math.round(n*1000)));
  assert.deepEqual(positions(showers[0]), positions(showers[320]));
  for (const left of [true, false]) {
    const banks = showers.map(frame => frame.filter(s => (s.x < 339) === left));
    assert.ok(banks.some(bank => !bank.length), 'sparks burn out between volleys');
    assert.ok(banks.some(bank => bank.length >= 100), 'a spray, not just the comet tips');
    // Follow the first spark from ignition for 0.4 s, before any can burn out.
    const start = banks.findIndex((bank, i) => i > 0 && !banks[i-1].length && bank.length);
    assert.ok(start > 0 && start + 8 < banks.length);
    // The draw order changes as adjacent brackets ignite; size stays constant.
    const first = banks[start][0];
    const path = banks.slice(start, start+9).map(bank => bank.find(s => s.size === first.size));
    assert.ok(path.every(Boolean), 'the same spark persists across frames');
    assert.ok(path[0].y >= 195, 'starts on the rail');
    assert.ok(path.every((p,i) => !i || p.y < path[i-1].y), 'travels upward');
    assert.ok(path[0].y - path[8].y > 15);
    const light = path.map(p => p.light);
    assert.ok(Math.max(...light)-Math.min(...light) > .4, 'brightness varies in flight');
  }
});

test('one continuous blimp orbit changes heading, elevation and size without changing the fireworks clock', () => {
  const {passes, frames} = recordShow(640);
  assert.equal(passes.length, 641, 'one hull per frame, including both turns');
  const near = passes[80], far = passes[400];
  assert.ok(passes[79].x < near.x && near.x < passes[81].x && near.width > 0, 'rightbound');
  assert.ok(passes[399].x > far.x && far.x > passes[401].x && far.width < 0, 'leftbound');
  assert.ok(near.y - far.y >= 24 && near.height > far.height * 1.5, 'lower and larger up front');
  for (const [i,p] of passes.entries()) {
    const half = Math.abs(p.width)/2;
    assert.ok(p.x-half >= 0 && p.x+half <= 480, 'even the turns are in frame');
    assert.ok(p.y - p.height/2 > 132, 'clear of the title');
    if (i) assert.ok(Math.hypot(p.x-passes[i-1].x, p.y-passes[i-1].y) < 2.2, 'no jumps');
  }
  const rounded = p => Object.values(p).map(v => Math.round(v*1000));
  assert.deepEqual(rounded(passes[0]), rounded(passes[640]));
  assert.deepEqual(frames[0].map(rounded), frames[320].map(rounded));
});
