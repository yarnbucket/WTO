import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('WTO opens on matchups while keeping the weekly summary available', () => {
  assert.match(html, /<div class="summary-screen" id="summaryScreen">/);
  assert.match(html, /<div class="screen app-hidden" id="trackerScreen">/);
  assert.match(html, /function openSummary\(\)/);
  assert.match(html, /function openTracker\(\)/);
});

test('installed WTO app points to the scoped cached shell', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  const serviceWorker = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(manifest.scope, './');
  assert.match(manifest.start_url, /^\.\/\?v=[1-9]\d*$/);
  const version=serviceWorker.match(/^const CACHE = 'wto-shell-v(\d+)(?:-[\w-]+)?';/m)?.[1];
  assert.ok(version);
  assert.equal(html.match(/navigator\.serviceWorker\.register\('\.\/sw\.js\?v=(\d+)'/)?.[1],version);
  const shell=serviceWorker.match(/const SHELL = \[([\s\S]*?)\];/)?.[1];
  assert.ok(shell);assert.match(shell, /'\.\/'/);assert.match(shell, /'\.\/index\.html'/);
});

test('all inline application scripts parse', () => {
  const blocks = html.split('<script').slice(1).map(x => x.slice(x.indexOf('>') + 1, x.indexOf('</script>')));
  for (const block of blocks) assert.doesNotThrow(() => new vm.Script(block));
});
