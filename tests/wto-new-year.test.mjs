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

test('gold trails lift in crossing pairs on both rails, clear, and repeat', () => {
  // Record the canvas paths, not the data that defines the launch positions.
  let tick, line, trails;
  const gradient = {addColorStop() {}};
  const ctx = {
    clearRect() { trails = []; },
    moveTo(x, y) { line = {x, y}; },
    quadraticCurveTo(cx, cy, endX, endY) { trails.push({...line, endX, endY}); },
    setTransform() {}, save() {}, restore() {}, translate() {}, scale() {},
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    beginPath() {}, fillRect() {}, lineTo() {}, stroke() {}
  };
  const scene = {classList: {toggle() {}}, querySelector: () => ({getContext: () => ctx})};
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
  const frames = [];
  for (let i = 0; i <= 320; i++) {
    tick(1000 + i * 50);
    frames.push(trails);
  }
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
