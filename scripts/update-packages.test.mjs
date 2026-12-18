import test from 'node:test';
import assert from 'node:assert/strict';
import { render, replaceBlock, pubTable, npmTable, tierColor } from './update-packages.mjs';

const README = 'a\n<!-- pub-packages:start -->\nold\n<!-- pub-packages:end -->\nb\n<!-- npm-packages:start -->\nold\n<!-- npm-packages:end -->\nc';

function fakeFetch(url) {
  const json = (o) => Promise.resolve({ ok: true, json: async () => o });
  if (url.includes('pub.dev/api/search') && !url.includes('page=2'))
    return json({ packages: [{ package: 'zeta' }, { package: 'alpha' }], next: 'https://pub.dev/api/search?q=x&page=2' });
  if (url.includes('page=2')) return json({ packages: [{ package: 'alpha' }, { package: 'mid' }] });
  if (url.includes('registry.npmjs.org')) return json({ total: 1, objects: [{ package: { name: 'react-x' } }] });
  if (url.includes('/score')) return json({ downloadCount30Days: { zeta: 9000, alpha: 300, mid: 10 }[url.split('/')[5]] });
  if (url.includes('api.npmjs.org')) return json({ downloads: 40 });
  return Promise.resolve({ ok: false, status: 404 });
}

test('discovers, dedupes, sorts and follows pagination', async () => {
  const out = await render(README, fakeFetch);
  const names = [...out.matchAll(/^\| `(.+?)` \| \[!\[pub\]/gm)].map((m) => m[1]);
  assert.deepEqual(names, ['zeta', 'alpha', 'mid']); // by downloads, highest first
  assert.match(out, /`react-x`/);
  assert.ok(out.startsWith('a\n') && out.endsWith('\nc'));
});

test('colours download badges by tier', async () => {
  const out = await render(README, fakeFetch);
  assert.match(out, /pub\/dm\/zeta\?color=ff6b00/);
  assert.match(out, /pub\/dm\/alpha\?color=2ea44f/);
  assert.doesNotMatch(out, /pub\/dm\/mid\?color/);
  assert.equal(tierColor(5000), 'ff6b00');
  assert.equal(tierColor(249), null);
});

test('is idempotent', async () => {
  const once = await render(README, fakeFetch);
  assert.equal(await render(once, fakeFetch), once);
});

test('refuses to overwrite when a registry returns nothing', async () => {
  const empty = (url) => Promise.resolve({ ok: true, json: async () => ({ packages: [], objects: [], total: 0 }) });
  await assert.rejects(render(README, empty), /empty list/);
});

test('fails on HTTP error and on missing markers', async () => {
  await assert.rejects(render(README, () => Promise.resolve({ ok: false, status: 500 })), /HTTP 500/);
  assert.throws(() => replaceBlock('no markers', 'pub-packages', 'x'), /not found/);
});

test('table rows match the existing README format', () => {
  assert.match(pubTable([{ name: 'p', downloads: 0 }]), /img\.shields\.io\/pub\/dm\/p/);
  assert.match(npmTable([{ name: 'n', downloads: 0 }]), /npmjs\.com\/package\/n/);
});
