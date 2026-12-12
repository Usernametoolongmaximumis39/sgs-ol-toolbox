import { sha256 } from '@hpke/common';

/*!
 * @hpke/common, Copyright (c) 2024 Ajitomi Daisuke
 * Based on noble-hashes, Copyright (c) 2022 Paul Miller (paulmillr.com)
 * MIT License
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// An HTTPS game inside an HTTP portal can lack SubtleCrypto. Keep verifying
// the same bytes and propagate native failures when the API is available.
export async function contentSha256(bytes, crypto = globalThis.crypto) {
  const subtle = crypto?.subtle;
  const hash = typeof subtle?.digest === 'function'
    ? new Uint8Array(await subtle.digest('SHA-256', bytes))
    : sha256(ArrayBuffer.isView(bytes)
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new Uint8Array(bytes));
  return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
}
