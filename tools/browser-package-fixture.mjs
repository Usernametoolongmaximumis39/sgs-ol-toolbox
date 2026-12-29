import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { verifyPackage } from '../src/core/packages.js';
import { inspectBrowserCode } from './distribution-build.mjs';

// Tests synthesize versions to exercise upgrade/rollback and intentionally
// invalid panels. Modify only the script string in this Playwright process.
// No runtime overrides, persistent grants, or changes to release files.
export async function withFixturePackages(script, packages) {
  const source = inspectBrowserCode(script);
  const legacy = [...source.matchAll(/JSON\.parse\(atob\("([A-Za-z0-9+/=]{1024,})"\)\)/g)];
  const compact = [...source.matchAll(/JSON\.parse\('([{}":,A-Za-z0-9_+/=-]{1024,})'\)/g)]
    .filter(([, encoded]) => {
      const table = JSON.parse(encoded);
      return typeof table.cards === 'string' && typeof table.ledger === 'string';
    });
  assert.equal(legacy.length + compact.length, 1, 'Expected a single package pin table in the test build');
  const encoded = (compact[0] ?? legacy[0])[1];
  const pins = compact.length
    ? Object.fromEntries(Object.entries(JSON.parse(encoded)).map(([id, bytes]) =>
      [id, Buffer.from(bytes, 'base64').toString('hex').match(/.{64}/g) ?? []]))
    : JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  assert.ok(Array.isArray(pins.cards) && Array.isArray(pins.ledger));
  for (const pkg of packages) {
    await verifyPackage(pkg);
    assert.equal(pkg.manifest.permissions, undefined, 'Never convert isolated packages into page fixtures');
    const hashes = pins[pkg.manifest.id] ??= [];
    if (!hashes.includes(pkg.sha256)) hashes.push(pkg.sha256);
  }
  const replacement = compact.length
    ? JSON.stringify(Object.fromEntries(Object.entries(pins).map(([id, hashes]) =>
      [id, Buffer.from(hashes.join(''), 'hex').toString('base64')])))
    : Buffer.from(JSON.stringify(pins)).toString('base64');
  return inspectBrowserCode(script, page => page.replace(encoded, () => replacement));
}

export async function routeFixturePackages(context, origin, packages) {
  const script = await readFile('release/market/dev/app.js', 'utf8');
  const body = await withFixturePackages(script, packages);
  await context.route(origin + '/dev/app.js', route => route.fulfill({ body, contentType: 'text/javascript; charset=utf-8' }));
}
