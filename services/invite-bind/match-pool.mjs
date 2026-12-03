// One SQLite Durable Object per activity. exchange() runs this in a transaction.
const LEASE = 75_000;
const REVIEW_AFTER = 60_000;
export function initializePool(sql) {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS members (
      code TEXT PRIMARY KEY, generation INTEGER NOT NULL, closed INTEGER NOT NULL,
      expires INTEGER NOT NULL, remaining INTEGER NOT NULL,
      given INTEGER NOT NULL DEFAULT 0, received INTEGER NOT NULL DEFAULT 0, queued INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, donor TEXT NOT NULL, recipient TEXT NOT NULL,
      generation INTEGER NOT NULL, result TEXT NOT NULL, issued INTEGER NOT NULL,
      UNIQUE(donor, recipient)
    );
    CREATE INDEX IF NOT EXISTS task_recipient ON tasks(recipient, result);
    CREATE INDEX IF NOT EXISTS task_donor ON tasks(donor, result);
  `);
}

export function updatePool(sql, {code, generation, op, pair, result, remaining}, now) {
  const run = (query, ...args) => sql.exec(query, ...args);
  const first = (query, ...args) => run(query, ...args).toArray()[0];
  const member = first("SELECT * FROM members WHERE code=?", code);
  // Undelivered offers are safe to recycle. Claimed tasks require an explicit result.
  run("DELETE FROM tasks WHERE result='offer' AND issued<=?", now-LEASE);
  const stats = () => {
    const row = first("SELECT given, received FROM members WHERE code=?", code);
    return { ...row, owed: Math.max(0, row.given - row.received) };
  };
  // The authenticated donor may cancel or report even after leaving the queue.
  if (op === 'cancel') {
    run("DELETE FROM tasks WHERE id=? AND donor=? AND generation=? AND result IN ('offer','issued')",
      pair, code, generation);
    return {ok:true,state:'cancelled'};
  }
  if (op === 'report') {
    const task = first("SELECT * FROM tasks WHERE id=? AND donor=? AND generation=?", pair, code, generation);
    if (!task || task.result === 'offer') return { error: 'task' };
    if (task.result === 'issued' || task.result === 'unknown') {
      run("UPDATE tasks SET result=? WHERE id=?", result, pair);
      if (result === 'ok') {
        run("UPDATE members SET given=given+1 WHERE code=?", code);
        run("UPDATE members SET received=received+1, queued=? WHERE code=?", now, task.recipient);
      }
    }
    return {ok:true, state:'recorded', ...stats()};
  }
  if (member && (generation < member.generation || generation === member.generation && member.closed && op !== 'leave')) {
    return {ok:true, state:'stale'};
  }
  if (op === 'claim') {
    const task = first("SELECT recipient FROM tasks WHERE id=? AND donor=? AND generation=? AND result='offer'",pair,code,generation);
    if (!task || !member || member.generation !== generation || member.expires <= now ||
        !first("SELECT code FROM members WHERE code=? AND expires>?",task.recipient,now)) return {ok:true,state:'stale'};
    run("UPDATE tasks SET result='issued', issued=? WHERE id=?",now,pair);
    return {ok:true,state:'claimed'};
  }
  const closing = op === 'leave';
  if (closing || (member && generation > member.generation)) {
    run("DELETE FROM tasks WHERE (donor=? OR recipient=?) AND result='offer'",code,code);
  }
  run(`INSERT INTO members(code,generation,closed,expires,remaining,queued) VALUES(?,?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET generation=excluded.generation,closed=excluded.closed,
    expires=excluded.expires,remaining=excluded.remaining`,
    code,generation,Number(closing),closing ? 0 : now+LEASE,closing ? 0 : remaining,now);
  const totals = stats();
  if (closing) return {ok:true,state:'paused',...totals};
  const unsettled = first("SELECT id, recipient, generation, result, issued FROM tasks WHERE donor=? AND result IN ('unknown','issued')",code);
  if (unsettled) {
    if (unsettled.result === 'issued' && now - unsettled.issued < REVIEW_AFTER) {
      return {ok:true,state:'waiting',...totals};
    }
    return {ok:true,state:'review',task:{
      pair:unsettled.id, target:unsettled.recipient, generation:unsettled.generation,
    },...totals};
  }
  if (remaining === 0) return {ok:true,state:'full',...totals};
  const dayStart = Math.floor((now + 8*3600_000)/86_400_000)*86_400_000 - 8*3600_000;
  if (first("SELECT COUNT(*) AS used FROM tasks WHERE donor=? AND result='ok' AND issued>=?",code,dayStart).used >= 3) {
    return {ok:true,state:'full',...totals};
  }
  if (first("SELECT id FROM tasks WHERE donor=? AND result='offer'",code)) {
    return {ok:true,state:'waiting',...totals};
  }
  const target = first(`SELECT m.code FROM members m WHERE m.code<>? AND m.expires>?
    AND (m.given>m.received OR (m.given=m.received AND m.remaining>0))
    AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.donor=? AND t.recipient=m.code)
    AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.recipient=m.code AND t.result IN ('offer','issued','unknown'))
    ORDER BY m.given-m.received DESC, m.queued ASC, m.code ASC LIMIT 1`,code,now,code);
  if (!target) return {ok:true,state:'waiting',...totals};
  const id = crypto.randomUUID();
  run("INSERT INTO tasks VALUES(?,?,?,?,'offer',?)",id,code,target.code,generation,now);
  return {ok:true,state:'matched',pair:id,code:target.code,...totals};
}
