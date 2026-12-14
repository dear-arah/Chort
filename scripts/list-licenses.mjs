#!/usr/bin/env node
// Prints a markdown table of every production (non-dev) npm package in the
// installed tree with its license, and flags copyleft/unknown licenses.
// No dependencies: reads `npm ls --omit=dev --all --json` and package.json files.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';


const tree = JSON.parse(execSync('npm ls --omit=dev --all --json --long', { encoding: 'utf8', maxBuffer: 64 << 20 }));
const seen = new Map();
(function walk(deps = {}) {
  for (const [name, info] of Object.entries(deps)) {
    const key = `${name}@${info.version}`;
    if (seen.has(key) || !info.version) continue;
    if (info.dev) continue;
    let license = typeof info.license === 'string' ? info.license : 'UNKNOWN';
    if (license === 'UNKNOWN' && info.path) {
      try {
        const pkg = JSON.parse(readFileSync(join(info.path, 'package.json'), 'utf8'));
        license = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? 'UNKNOWN';
      } catch {}
    }
    seen.set(key, { name, version: info.version, license });
    walk(info.dependencies);
  }
})(tree.dependencies);

const rows = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
const flagged = rows.filter((r) => /GPL|AGPL|LGPL|SSPL|UNKNOWN|UNLICENSED/i.test(r.license));
const counts = rows.reduce((m, r) => ((m[r.license] = (m[r.license] ?? 0) + 1), m), {});
console.log(`Production npm packages: ${rows.length}\n`);
console.log('| License | Packages |\n|---|---|');
for (const [l, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`| ${l} | ${n} |`);
console.log(`\nFlagged (copyleft/unknown): ${flagged.length ? flagged.map((r) => `${r.name}@${r.version} (${r.license})`).join(', ') : 'none'}\n`);
console.log('| Package | Version | License |\n|---|---|---|');
for (const r of rows) console.log(`| ${r.name} | ${r.version} | ${r.license} |`);
