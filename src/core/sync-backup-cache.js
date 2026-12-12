import { openRecordTable, readRows, writeRows } from '../shared/indexed-records.js';

const gameId = row => row.gameId;
const valid = snapshot => Array.isArray(snapshot?.matches) && Array.isArray(snapshot.ledger?.events);

export function openSyncBackupCache(win, scope, databaseName = 'sgs-toolbox-cloud-backups') {
  const { transaction, range } = openRecordTable(win, scope, databaseName, 'backups');
  let recent;
  function write(store, key, previous, next, revision) {
    const { matches, ledger, ...header } = next;
    const { events, ...details } = ledger;
    writeRows(store, key, 'matches', previous?.matches || [], matches, gameId);
    writeRows(store, key, 'events', previous?.ledger.events || [], events);
    store.put({ ...header, ledger: details, rowRevision: revision }, key);
  }
  async function get(key) {
    let revision;
    const value = await transaction('readwrite', (store, read, done) => {
      read(store.get(key), header => {
        if (!header) return;
        if (valid(header)) {
          // Upgrade the original single-value cache atomically on first use.
          revision = 1;
          write(store, key, null, header, revision);
          done(header);
          return;
        }
        const { rowRevision, ...snapshot } = header;
        if (!Number.isSafeInteger(rowRevision) || !snapshot.ledger) return;
        revision = rowRevision;
        readRows(store, read, range, key, 'matches', snapshot);
        readRows(store, read, range, key, 'events', snapshot.ledger);
        done(snapshot);
      });
    });
    recent = { key, revision, value };
    return value;
  }
  async function put(key, snapshot, expected) {
    if (recent?.key !== key) await get(key);
    const baseline = recent;
    if (baseline.key !== key) return false;
    const revision = (baseline.revision || 0) + 1;
    const accepted = await transaction('readwrite', (store, read, done) => {
      read(store.get(key), header => {
        const previous = header?.cursor;
        if (previous?.epoch !== expected?.epoch || previous?.seq !== expected?.seq ||
            header?.rowRevision !== baseline.revision || valid(header)) return done(false);
        write(store, key, baseline.value, snapshot, revision);
        done(true);
      });
    });
    if (accepted) recent = { key, revision, value: snapshot };
    return accepted;
  }
  return { get, put };
}
