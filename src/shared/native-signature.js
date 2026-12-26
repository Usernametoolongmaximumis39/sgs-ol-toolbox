import { ed25519 } from '@noble/curves/ed25519';
import { nativePermissionsFor } from './native-permissions.js';

/*!
 * @noble/curves and @noble/hashes
 * The MIT License (MIT)
 * Copyright (c) 2022 Paul Miller (https://paulmillr.com)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the “Software”), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */

// Sign the content digest and the core's own permission inventory. A core
// that doesn't know the same capabilities cannot authorize a new revision.
export function nativeUpdateMessage({ manifest: { id, version }, sha256 }) {
  return new TextEncoder().encode(JSON.stringify([
    'sgs-toolbox-native-update-v1', id, version, sha256, nativePermissionsFor(id),
  ]));
}

export const isNativeSignature = value => typeof value === 'string' && value.length === 128 && /^[0-9a-f]+$/.test(value);

// Synchronous in both the desktop store and browser, including HTTP portals
// without SubtleCrypto. Only memoize successful, immutable package snapshots.
const verified = new WeakMap();
export function hasNativeSignature(pkg, publicKey) {
  if (!publicKey || !isNativeSignature(pkg.nativeSignature)) return false;
  if (verified.get(pkg) === publicKey) return true;
  try {
    if (!ed25519.verify(pkg.nativeSignature, nativeUpdateMessage(pkg), publicKey, { zip215: false })) return false;
    if (Object.isFrozen(pkg) && Object.isFrozen(pkg.manifest)) verified.set(pkg, publicKey);
    return true;
  } catch { return false; }
}
