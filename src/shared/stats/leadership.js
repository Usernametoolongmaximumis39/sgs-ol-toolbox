// Account keys come from the local journal's SHA-256 projection. Leader state
// never stores the account, permissions, game data or submission credentials.
const keyPattern = /^[a-f0-9]{64}$/;
const lockPrefix = 'sgs-toolbox-stats:';
const leaseMs = 180000; // Allow for background timer throttling.
const renewMs = 45000;

function webLock(locks, slot, current) {
  return new Promise((resolve, reject) => {
    let held;
    const done = locks.request(lockPrefix + slot.key, { mode: 'exclusive', ifAvailable: true }, (lock) => {
      if (!lock || !current()) {
        resolve(false);
        return;
      }
      // Resolve the caller immediately, but keep the browser callback open.
      return new Promise((unlock) => {
        held = slot.unlock = unlock;
        resolve(true);
      });
    });
    Promise.resolve(done).then(() => {
      if (slot.unlock === held) slot.unlock = null;
      resolve(false);
    }, reject);
  });
}

function openLeases(win, current) {
  return new Promise((resolve, reject) => {
    const request = win.indexedDB.open('sgs-toolbox-stats-leases-v1', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('leases');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(Error('blocked'));
    };
    request.onsuccess = () => {
      if (blocked || !current()) {
        request.result.close();
        resolve(null);
      } else resolve(request.result);
    };
  });
}

// Read, check and write within one serialized IDB transaction. A delayed
// release may only remove the exact lease it originally created.
function changeLease(slot, current, now, remove = false) {
  return new Promise((resolve, reject) => {
    const tx = slot.db.transaction('leases', 'readwrite');
    const leases = tx.objectStore('leases');
    const request = leases.get(slot.key);
    let until = 0;
    request.onsuccess = () => {
      const old = request.result;
      if (remove) {
        if (old?.owner === slot.owner) leases.delete(slot.key);
        return;
      }
      if (!current()) return;
      const at = now();
      if (old && old.owner !== slot.owner && old.until > at && old.until <= at + leaseMs) return;
      until = at + leaseMs;
      leases.put({ owner: slot.owner, until }, slot.key);
    };
    tx.onabort = () => reject(Error('lease'));
    tx.oncomplete = () => {
      if (!remove && current()) slot.until = until;
      resolve(until > now());
    };
  });
}

export function createLeadership(win) {
  const now = () => win.Date?.now?.() ?? Date.now();
  let slot = null;

  function owns(key) {
    if (!slot || slot.key !== key) return false;
    if (slot.unlock) return true;
    const left = slot.until - now();
    return left > 0 && left <= leaseMs;
  }

  function release() {
    const old = slot;
    if (!old) return;
    slot = null;
    win.removeEventListener?.('pagehide', release);
    old.cancel?.();
    old.unlock?.();
    if (old.db) {
      // Closing lets already-started transactions finish. Crashes use the TTL.
      void changeLease(old, () => false, now, true).catch(() => {});
      old.db.close();
    }
  }

  async function attempt(s) {
    const current = () => slot === s;
    const locks = win.navigator?.locks;
    // Never bypass a busy or denied Web Lock with a separate IDB lease.
    if (typeof locks?.request === 'function') return webLock(locks, s, current);
    if (!s.db) {
      const bytes = win.crypto.getRandomValues(new Uint8Array(16));
      s.owner = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      const db = await openLeases(win, current);
      if (!db || !current()) {
        db?.close();
        return false;
      }
      s.db = db;
      db.onversionchange = db.onclose = () => {
        if (current()) release();
      };
    }
    return changeLease(s, current, now);
  }

  function acquire(key) {
    if (slot && slot.key !== key) release();
    if (typeof key !== 'string' || !keyPattern.test(key)) return Promise.resolve(false);
    if (!slot) {
      slot = { key, until: 0 };
      win.addEventListener?.('pagehide', release);
    }
    const s = slot;
    if (s.pending) return s.pending;
    if (s.unlock || (owns(key) && now() < s.until - leaseMs + renewMs)) return Promise.resolve(true);
    const cancelled = new Promise((resolve) => {
      s.cancel = () => resolve(false);
    });
    s.pending = Promise.race([attempt(s), cancelled])
      .catch(() => {
        s.until = 0;
        return false;
      })
      .then((ok) => {
        s.pending = s.cancel = null;
        return ok && slot === s && owns(key);
      });
    return s.pending;
  }

  return { acquire, owns, release };
}
