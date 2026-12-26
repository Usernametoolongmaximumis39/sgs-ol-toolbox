// Stand in for the core's build-time pins when the test itself builds a
// package. Do not derive trust from installed records, catalogs or downloads.
export function createFixturePins() {
  const nativePins = Object.create(null);
  function pin(pkg) {
    const { manifest, sha256 } = pkg;
    if (manifest.permissions !== undefined || !/^[0-9a-f]{64}$/.test(sha256)) throw Error('Expected a native test package');
    const hashes = nativePins[manifest.id] ??= [];
    if (!hashes.includes(sha256)) hashes.push(sha256);
    return pkg;
  }
  return { nativePins, pin };
}
