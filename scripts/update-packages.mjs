// Rebuilds the pub.dev and npm package tables in README.md from the registries.
// Run: node scripts/update-packages.mjs [--check]
// --check exits 1 when README.md is out of date, without writing.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const CONFIG = {
  pubPublisher: process.env.PUB_PUBLISHER ?? 'romanticdeveloper.com',
  npmMaintainer: process.env.NPM_MAINTAINER ?? 'romanticdeveloper',
  // Last-30-day downloads at or above `min` get that badge colour. First match wins.
  tiers: [
    { min: 5000, color: 'ff6b00' },
    { min: 250, color: '2ea44f' },
  ],
};

export function tierColor(downloads, tiers = CONFIG.tiers) {
  return tiers.find((t) => downloads >= t.min)?.color ?? null;
}

const colorParam = (c) => (c ? `?color=${c}` : '');

const PUB = 'pub-packages';
const NPM = 'npm-packages';

async function getJson(fetchFn, url, headers = {}) {
  const res = await fetchFn(url, { headers });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

export async function listPubPackages(fetchFn, publisher) {
  const names = [];
  let url = `https://pub.dev/api/search?q=${encodeURIComponent(`publisher:${publisher}`)}`;
  while (url) {
    const page = await getJson(fetchFn, url, { Accept: 'application/vnd.pub.v2+json' });
    for (const p of page.packages ?? []) names.push(p.package);
    url = page.next ?? null;
  }
  return [...new Set(names)].sort();
}

export async function listNpmPackages(fetchFn, maintainer) {
  const names = [];
  for (let from = 0; ; ) {
    const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(`maintainer:${maintainer}`)}&size=100&from=${from}`;
    const page = await getJson(fetchFn, url);
    for (const o of page.objects ?? []) names.push(o.package.name);
    from += page.objects?.length ?? 0;
    if (!page.objects?.length || from >= page.total) break;
  }
  return [...new Set(names)].sort();
}

export async function pubDownloads(fetchFn, name) {
  return (await getJson(fetchFn, `https://pub.dev/api/packages/${name}/score`)).downloadCount30Days ?? 0;
}

export async function npmDownloads(fetchFn, name) {
  return (await getJson(fetchFn, `https://api.npmjs.org/downloads/point/last-month/${name}`)).downloads ?? 0;
}

// Highest downloads first, ties by name.
function byDownloads(items) {
  return [...items].sort((a, b) => b.downloads - a.downloads || a.name.localeCompare(b.name));
}

export function pubTable(items, tiers = CONFIG.tiers) {
  const rows = byDownloads(items).map(
    ({ name: n, downloads }) =>
      `| \`${n}\` | [![pub](https://img.shields.io/pub/v/${n}?label=pub)](https://pub.dev/packages/${n}) | ![downloads](https://img.shields.io/pub/dm/${n}${colorParam(tierColor(downloads, tiers))}) | ![likes](https://img.shields.io/pub/likes/${n}) | ![points](https://img.shields.io/pub/points/${n}) |`,
  );
  return ['| Package | Version | Downloads | Likes | Points |', '| --- | --- | --- | --- | --- |', ...rows].join('\n');
}

export function npmTable(items, tiers = CONFIG.tiers) {
  const rows = byDownloads(items).map(
    ({ name: n, downloads }) =>
      `| \`${n}\` | [![npm](https://img.shields.io/npm/v/${n}?label=npm)](https://www.npmjs.com/package/${n}) | ![downloads](https://img.shields.io/npm/dm/${n}${colorParam(tierColor(downloads, tiers))}) |`,
  );
  return ['| Package | Version | Downloads |', '| --- | --- | --- |', ...rows].join('\n');
}

export function replaceBlock(readme, marker, body) {
  const re = new RegExp(`(<!-- ${marker}:start -->\\n)[\\s\\S]*?(\\n<!-- ${marker}:end -->)`);
  if (!re.test(readme)) throw new Error(`markers for ${marker} not found in README.md`);
  return readme.replace(re, (_, a, b) => `${a}${body}${b}`);
}

export async function render(readme, fetchFn = fetch, config = CONFIG) {
  const [pub, npm] = await Promise.all([
    listPubPackages(fetchFn, config.pubPublisher),
    listNpmPackages(fetchFn, config.npmMaintainer),
  ]);
  if (!pub.length || !npm.length) throw new Error(`empty list (pub=${pub.length}, npm=${npm.length}), refusing to overwrite`);
  const withDownloads = (names, get) =>
    Promise.all(names.map(async (name) => ({ name, downloads: await get(fetchFn, name) })));
  const [pubItems, npmItems] = await Promise.all([
    withDownloads(pub, pubDownloads),
    withDownloads(npm, npmDownloads),
  ]);
  return replaceBlock(
    replaceBlock(readme, PUB, pubTable(pubItems, config.tiers)),
    NPM,
    npmTable(npmItems, config.tiers),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../README.md', import.meta.url);
  const before = await readFile(file, 'utf8');
  const after = await render(before);
  if (process.argv.includes('--check')) {
    if (before !== after) { console.error('README.md package tables are out of date'); process.exit(1); }
  } else if (before !== after) {
    await writeFile(file, after);
    console.log('README.md updated');
  } else {
    console.log('README.md already up to date');
  }
}
