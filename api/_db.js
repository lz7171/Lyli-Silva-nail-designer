// gvp:pg — conexão com o banco PostgreSQL (banco grátis da Vercel / Neon). Use só no servidor (pasta api/).
// A Vercel cria a DATABASE_URL sozinha quando o banco é ligado ao projeto (gvp db vercel).
//   const { db, sql } = require('./_db');
//   const linhas = await sql('SELECT * FROM leads WHERE id = $1', [id]);      // jeito Postgres
//   const [linhas2] = await db().query('SELECT * FROM leads WHERE id = ?', [id]); // jeito antigo (MySQL) também funciona
const { Pool, types } = require('pg');

types.setTypeParser(20, v => (v === null ? null : Number(v)));   // COUNT(*) e ids BIGSERIAL viram número
types.setTypeParser(1082, v => v);                                  // DATE fica 'AAAA-MM-DD' (sem mudar de dia por fuso)

let pool;
function erro(code, msg) { const e = new Error(msg); e.code = code; return e; }

function lerConfig() {
  const raw = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim().replace(/^(['"])(.*)\1$/s, '$2').trim();
  if (!raw) throw erro('ENV_MISSING', 'DATABASE_URL não está definida no ambiente (ligue o banco: gvp db vercel)');
  let u;
  try { u = new URL(raw); } catch { throw erro('ENV_INVALID', 'DATABASE_URL inválida. Formato: postgresql://usuario:senha@host/banco'); }
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw erro('ENV_INVALID', 'DATABASE_URL deve começar com postgresql:// (o banco grátis da Vercel é PostgreSQL)');
  const local = ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
  const semSsl = local || u.searchParams.get('sslmode') === 'disable' || u.searchParams.get('ssl') === 'false';
  for (const k of ['sslmode', 'ssl', 'channel_binding', 'sslrootcert', 'sslaccept']) u.searchParams.delete(k);
  return {
    connectionString: u.toString(),
    ssl: semSsl ? false : { rejectUnauthorized: true },   // TLS verificado (Neon usa certificado público)
    max: 2, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000,
  };
}

function pg() {
  if (!pool) { pool = new Pool(lerConfig()); pool.on('error', e => console.error('[db] conexão perdida:', e.code || e.message)); }
  return pool;
}

const UNID = { SECOND: 'secs', MINUTE: 'mins', HOUR: 'hours', DAY: 'days', WEEK: 'weeks', MONTH: 'months', YEAR: 'years' };
const FMT = s => s.replace(/%Y/g, 'YYYY').replace(/%m/g, 'MM').replace(/%d/g, 'DD').replace(/%H/g, 'HH24').replace(/%i/g, 'MI').replace(/%s/g, 'SS');
// SQL no estilo MySQL → Postgres (só o que é comum nas APIs simples)
function paraPg(q) {
  let s = String(q);
  if (!/\$\d/.test(s)) { let i = 0; s = s.replace(/('(?:[^']|'')*')|\?/g, (m, str) => (str ? str : '$' + (++i))); }
  return s
    .replace(/`([^`]+)`/g, '"$1"')
    .replace(/INTERVAL\s+(\$\d+|\d+)\s+(SECOND|MINUTE|HOUR|DAY|WEEK|MONTH|YEAR)S?\b/gi, (m, n, u) => `make_interval(${UNID[u.toUpperCase()]} => (${n})::int)`)
    .replace(/DATE_FORMAT\(\s*([^,()]+?)\s*,\s*'([^']*)'\s*\)/gi, (m, c, f) => `to_char(${c}, '${FMT(f)}')`)
    .replace(/^\s*INSERT\s+IGNORE\s+INTO([\s\S]*?);?\s*$/i, 'INSERT INTO$1 ON CONFLICT DO NOTHING');
}

// compatível com mysql2: SELECT → [linhas]; INSERT/UPDATE/DELETE → [{ insertId, affectedRows }]
async function query(q, params = []) {
  let text = paraPg(q);
  const ins = /^\s*INSERT\b/i.test(text) && !/\bRETURNING\b/i.test(text);
  if (ins) text = text.replace(/;?\s*$/, ' RETURNING *');
  const r = await pg().query(text, params);
  if (r.command === 'SELECT' || (!ins && r.fields && r.fields.length && !/^(INSERT|UPDATE|DELETE)$/.test(r.command))) return [r.rows, r.fields];
  const first = r.rows && r.rows[0];
  return [{ insertId: first && first.id !== undefined ? first.id : undefined, affectedRows: r.rowCount, rows: r.rows }, undefined];
}

async function sql(text, params = []) { const r = await pg().query(text, params); return r.rows; }
function db() { return { query }; }

module.exports = { db, sql, query, pool: pg };
