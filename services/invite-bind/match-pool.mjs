const LEASE = 75_000;
const PAIR_WINDOW = 180_000;

export function initializePool(sql) {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS members (
      code TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL, available INTEGER NOT NULL,
      owner_until INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      owner TEXT PRIMARY KEY, generation INTEGER NOT NULL, closed INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pairs (
      id TEXT PRIMARY KEY, left_code TEXT NOT NULL, right_code TEXT NOT NULL,
      left_result TEXT, right_result TEXT, expires INTEGER NOT NULL,
      UNIQUE(left_code, right_code)
    );
    CREATE INDEX IF NOT EXISTS pair_left ON pairs(left_code, expires);
    CREATE INDEX IF NOT EXISTS pair_right ON pairs(right_code, expires);
    CREATE INDEX IF NOT EXISTS member_expires ON members(expires);
  `);
}

export function updatePool(sql, { code, owner, op, remaining, pair, result, generation }, now) {
  const query = (statement, ...args) => sql.exec(statement, ...args);
  const member = query("SELECT owner, owner_until FROM members WHERE code = ?", code).toArray()[0];
  if (member && member.owner !== owner && (op !== "poll" || member.owner_until > now)) {
    return { error: "owner" };
  }
  if (op === "leave") {
    closeGeneration(true);
    return { ok: true, state: "paused" };
  }
  if (op === "report") {
    if (!member) return { ok: true, state: "expired" };
    const match = query("SELECT * FROM pairs WHERE id = ? AND (left_code = ? OR right_code = ?)",
      pair, code, code).toArray()[0];
    if (!match) return { ok: true, state: "expired" };
    if (match.left_code === code) {
      query("UPDATE pairs SET left_result = COALESCE(left_result, ?) WHERE id = ?", result, pair);
    } else {
      query("UPDATE pairs SET right_result = COALESCE(right_result, ?) WHERE id = ?", result, pair);
    }
    return { ok: true, state: "recorded" };
  }
  if (!closeGeneration(false)) return { ok: true, state: "stale" };

  query(`INSERT INTO members VALUES(?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET owner = excluded.owner, expires = excluded.expires,
    available = excluded.available, owner_until = excluded.owner_until`,
  code, owner, now + LEASE, remaining, now + 86_400_000);
  const active = query(`SELECT * FROM pairs
    WHERE expires > ? AND (left_code = ? OR right_code = ?)
    AND (left_result IS NULL OR right_result IS NULL)`, now, code, code).toArray()[0];
  if (active) {
    const left = active.left_code === code;
    const mine = left ? active.left_result : active.right_result;
    const other = left ? active.right_code : active.left_code;
    const theirs = left ? active.right_result : active.left_result;
    const partner = query("SELECT expires, available FROM members WHERE code = ?", other).toArray()[0];
    if (mine) return { ok: true, state: "returning" };
    if (theirs === "rejected" || theirs === "unknown" ||
        (!theirs && !(partner?.expires > now && partner.available > 0))) {
      return { ok: true, state: "waiting" };
    }
    return { ok: true, state: "matched", pair: active.id, code: other };
  }

  if (remaining === 0) return { ok: true, state: "full" };
  const candidate = query(`
    SELECT code FROM members AS m
    WHERE m.expires > ? AND m.available > 0 AND m.owner <> ? AND lower(m.code) <> lower(?)
    AND NOT EXISTS (
      SELECT 1 FROM pairs p WHERE (p.left_code = m.code OR p.right_code = m.code)
      AND p.expires > ? AND (p.left_result IS NULL OR p.right_result IS NULL)
    )
    AND NOT EXISTS (
      SELECT 1 FROM pairs p WHERE p.left_code = min(m.code, ?) AND p.right_code = max(m.code, ?)
    )
    ORDER BY m.expires, m.code LIMIT 1`, now, owner, code, now, code, code).toArray()[0];
  if (!candidate) return { ok: true, state: "waiting" };
  const id = crypto.randomUUID();
  const [left, right] = [code, candidate.code].sort();
  query("INSERT INTO pairs VALUES (?, ?, ?, NULL, NULL, ?)", id, left, right, now + PAIR_WINDOW);
  // Give the peer a poll to learn about the match before supplying their code.
  return { ok: true, state: "waiting" };

  function closeGeneration(closed) {
    const session = query("SELECT generation, closed FROM sessions WHERE owner = ?", owner).toArray()[0];
    if (session && (generation < session.generation ||
        (generation === session.generation && session.closed && !closed))) return false;
    if (session && generation === session.generation && !closed) return true;
    query(`INSERT INTO sessions VALUES (?, ?, ?) ON CONFLICT(owner)
      DO UPDATE SET generation = excluded.generation, closed = excluded.closed`,
    owner, generation, Number(closed));
    // A new activation never inherits the matching reply from the previous one.
    query(`UPDATE pairs SET expires = ? WHERE expires > ? AND (left_code IN
      (SELECT code FROM members WHERE owner = ?) OR right_code IN (SELECT code FROM members WHERE owner = ?))`,
    now, now, owner, owner);
    query("UPDATE members SET expires = 0, available = 0 WHERE owner = ?", owner);
    return true;
  }
}
