// db.js — SQLite storage. No external DB needed, file lives on disk (data.db).
const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'data.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS clicks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer TEXT NOT NULL,
    telegram_user_id TEXT,
    group_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS joins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer TEXT NOT NULL,
    telegram_user_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(telegram_user_id, group_id)
  );

  CREATE TABLE IF NOT EXISTS pending_clicks (
    telegram_user_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    referrer TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (telegram_user_id, group_id)
  );

  CREATE TABLE IF NOT EXISTS invite_links (
    referrer TEXT NOT NULL,
    group_id TEXT NOT NULL,
    invite_link TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (referrer, group_id)
  );
`);

function recordClick(referrer, groupId, telegramUserId = null) {
  db.prepare(
    `INSERT INTO clicks (referrer, telegram_user_id, group_id) VALUES (?, ?, ?)`
  ).run(referrer, telegramUserId, groupId);

  if (telegramUserId) {
    // Remember who referred this Telegram user, so that when they later
    // send a join request we know which referrer to credit.
    db.prepare(
      `INSERT INTO pending_clicks (telegram_user_id, group_id, referrer)
       VALUES (?, ?, ?)
       ON CONFLICT(telegram_user_id, group_id) DO UPDATE SET referrer = excluded.referrer, created_at = datetime('now')`
    ).run(telegramUserId, groupId, referrer);
  }
}

function getReferrerForUser(telegramUserId, groupId) {
  const row = db
    .prepare(`SELECT referrer FROM pending_clicks WHERE telegram_user_id = ? AND group_id = ?`)
    .get(telegramUserId, groupId);
  return row ? row.referrer : null;
}

function recordJoin(referrer, telegramUserId, groupId) {
  try {
    db.prepare(
      `INSERT INTO joins (referrer, telegram_user_id, group_id) VALUES (?, ?, ?)`
    ).run(referrer, telegramUserId, groupId);
    return true; // new join counted
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      return false; // already counted (duplicate join request), ignore
    }
    throw err;
  }
}

function saveInviteLink(referrer, groupId, inviteLink) {
  db.prepare(
    `INSERT INTO invite_links (referrer, group_id, invite_link) VALUES (?, ?, ?)
     ON CONFLICT(referrer, group_id) DO UPDATE SET invite_link = excluded.invite_link, created_at = datetime('now')`
  ).run(referrer, groupId, inviteLink);
}

function getInviteLink(referrer, groupId) {
  const row = db
    .prepare(`SELECT invite_link FROM invite_links WHERE referrer = ? AND group_id = ?`)
    .get(referrer, groupId);
  return row ? row.invite_link : null;
}

function getReferrerByInviteLink(inviteLink, groupId) {
  const row = db
    .prepare(`SELECT referrer FROM invite_links WHERE invite_link = ? AND group_id = ?`)
    .get(inviteLink, groupId);
  return row ? row.referrer : null;
}

function getReferrerSummary(groupId) {
  const rows = db.prepare(`
    SELECT
      referrer,
      (SELECT COUNT(*) FROM clicks c WHERE c.referrer = r.referrer AND c.group_id = ?) as clicks,
      (SELECT COUNT(*) FROM joins j WHERE j.referrer = r.referrer AND j.group_id = ?) as joins
    FROM (
      SELECT referrer FROM clicks WHERE group_id = ?
      UNION
      SELECT referrer FROM joins WHERE group_id = ?
    ) r
    ORDER BY joins DESC, clicks DESC
  `).all(groupId, groupId, groupId, groupId);
  return rows;
}

function rangeToSql(range) {
  switch (range) {
    case 'today':
      return `date(created_at) = date('now', 'localtime')`;
    case 'yesterday':
      return `date(created_at) = date('now', '-1 day', 'localtime')`;
    case '7d':
      return `created_at >= datetime('now', '-7 days')`;
    case '30d':
      return `created_at >= datetime('now', '-30 days')`;
    default:
      return `1=1`; // all time
  }
}

function getStats(range) {
  const where = rangeToSql(range);

  const clicksTotal = db.prepare(`SELECT COUNT(*) c FROM clicks WHERE ${where}`).get().c;
  const clicksUnique = db.prepare(
    `SELECT COUNT(DISTINCT telegram_user_id) c FROM clicks WHERE ${where} AND telegram_user_id IS NOT NULL`
  ).get().c;
  const joinsTotal = db.prepare(`SELECT COUNT(*) c FROM joins WHERE ${where}`).get().c;
  const joinsUnique = db.prepare(
    `SELECT COUNT(DISTINCT telegram_user_id) c FROM joins WHERE ${where}`
  ).get().c;

  const cvr = clicksTotal > 0 ? (joinsTotal / clicksTotal) * 100 : 0;

  const hourly = db.prepare(`
    SELECT strftime('%H', created_at) hour, COUNT(*) c
    FROM clicks WHERE ${where}
    GROUP BY hour ORDER BY hour
  `).all();

  const hourlyJoins = db.prepare(`
    SELECT strftime('%H', created_at) hour, COUNT(*) c
    FROM joins WHERE ${where}
    GROUP BY hour ORDER BY hour
  `).all();

  const members = db.prepare(`
    SELECT referrer,
      (SELECT COUNT(*) FROM joins j2 WHERE j2.referrer = joins.referrer AND ${where.replace(/created_at/g, 'j2.created_at')}) as joins_count,
      (SELECT COUNT(DISTINCT telegram_user_id) FROM joins j3 WHERE j3.referrer = joins.referrer AND ${where.replace(/created_at/g, 'j3.created_at')}) as joins_unique
    FROM joins
    WHERE ${where}
    GROUP BY referrer
    ORDER BY joins_count DESC
  `).all();

  return {
    clicks: { total: clicksTotal, unique: clicksUnique },
    joins: { total: joinsTotal, unique: joinsUnique },
    cvr: Math.round(cvr * 10) / 10,
    hourly: { clicks: hourly, joins: hourlyJoins },
    members
  };
}

module.exports = {
  db,
  recordClick,
  getReferrerForUser,
  recordJoin,
  getStats,
  saveInviteLink,
  getInviteLink,
  getReferrerByInviteLink,
  getReferrerSummary
};
