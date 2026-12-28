import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { verifyPackage } from '../src/core/packages.js';
import { inspectBrowserCode } from './distribution-build.mjs';

// Tests synthesize versions to exercise upgrade/rollback and intentionally
// invalid panels. Modify only the script string in this Playwright process.
// No runtime overrides, persistent grants, or changes to release files.
export async function withFixturePackages(script, packages) {
  const entries = [...inspectBrowserCode(script).matchAll(/JSON\.parse\(atob\("([A-Za-z0-9+/=]{1024,})"\)\)/g)];
  assert.equal(entries.length, 1, 'Expected a single package pin table in the test build');
  const encoded = entries[0][1];
  const pins = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  assert.ok(Array.isArray(pins.cards) && Array.isArray(pins.ledger));
  for (const pkg of packages) {
    await verifyPackage(pkg);
    assert.equal(pkg.manifest.permissions, undefined, 'Never convert isolated packages into page fixtures');
    const hashes = pins[pkg.manifest.id] ??= [];
    if (!hashes.includes(pkg.sha256)) hashes.push(pkg.sha256);
  }
  return inspectBrowserCode(script, page => page.replace(encoded, Buffer.from(JSON.stringify(pins)).toString('base64')));
}

export async function routeFixturePackages(context, origin, packages) {
  const script = await readFile('release/market/dev/app.js', 'utf8');
  const body = await withFixturePackages(script, packages);
  await context.route(origin + '/dev/app.js', route => route.fulfill({ body, contentType: 'text/javascript; charset=utf-8' }));
}
