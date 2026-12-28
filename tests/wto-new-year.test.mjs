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
