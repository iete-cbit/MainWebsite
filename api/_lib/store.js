/**
 * Future-proof serverless storage layer for CBIT IETE Student Forum.
 *
 * Automatic backend priority:
 *   1. Supabase Postgres + Storage (RECOMMENDED for scale):
 *      Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (optional SUPABASE_STORAGE_BUCKET).
 *      Uses stateless HTTPS PostgREST calls (zero TCP pool exhaustion on Vercel), real
 *      indexed tables, RLS lockdown, and public CDN image storage.
 *   2. Upstash Redis (fallback / optional fast rate-limit counters):
 *      Set KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_*).
 *      If both Supabase and Upstash are set, Postgres holds durable data & Redis handles
 *      high-burst rate-limit counters.
 *   3. Local JSON file (.data/store.json) when running locally without env vars.
 *
 * Files under api/_lib are not exposed as routes by Vercel.
 */
import fs from 'node:fs';
import path from 'node:path';

const supabaseUrl = () => {
  const raw = String(process.env.SUPABASE_URL || '').trim();
  if (!raw) return '';
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
};
const supabaseKey = () => String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const supabaseBucket = () => process.env.SUPABASE_STORAGE_BUCKET || 'iete-media';

const redisUrl = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const redisToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

export const hasSupabase = () => Boolean(supabaseUrl() && supabaseKey());
export const hasRedis = () => Boolean(redisUrl() && redisToken());

/** 'postgres' (Supabase), 'redis' (Upstash), 'file' (local dev), or 'none'. */
export function storageMode() {
  if (hasSupabase()) return 'postgres';
  if (hasRedis()) return 'redis';
  return process.env.VERCEL || process.env.RENDER ? 'none' : 'file';
}

export function mediaMode() {
  if (hasSupabase()) return 'supabase-storage';
  if (hasRedis()) return 'redis-inline';
  return process.env.VERCEL || process.env.RENDER ? 'none' : 'file';
}

export class StorageNotConfiguredError extends Error {
  constructor() {
    super(
      'Database not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (recommended) or Upstash Redis KV vars in Render (or Vercel), then redeploy.'
    );
    this.status = 503;
  }
}

/* ---------------- Supabase Postgres (PostgREST over HTTPS) ---------------- */

function supaAuthHeaders() {
  const key = supabaseKey();
  // New Supabase secret keys (sb_secret_...) are NOT JWTs and must only be sent via `apikey`.
  // Legacy service_role JWTs (eyJ...) also require `Authorization: Bearer`.
  return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

function supaHeaders(extra = {}) {
  return {
    ...supaAuthHeaders(),
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function supaFetch(pathname, init = {}) {
  const res = await fetch(`${supabaseUrl()}${pathname}`, {
    ...init,
    headers: supaHeaders(init.headers),
  });
  if (res.status === 204) return null;
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) {
    let msg =
      (data && typeof data === 'object' && (data.message || data.error || data.hint)) ||
      `Supabase error (${res.status})`;
    if (typeof msg === 'string' && msg.includes('permission denied for table')) {
      const key = supabaseKey();
      if (key.startsWith('sb_publishable_')) {
        msg =
          'SUPABASE_SERVICE_ROLE_KEY in Render is still a Publishable key (sb_publishable_...). Replace it with your Secret key (sb_secret_...) and Save.';
      } else if (key.startsWith('eyJ')) {
        try {
          const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
          if (payload?.role === 'anon') {
            msg =
              'SUPABASE_SERVICE_ROLE_KEY in Render is set to the public anon key. Replace it with your Secret key (sb_secret_...) and Save.';
          }
        } catch {
          // ignore malformed JWT payload
        }
      } else if (key.startsWith('sb_secret_')) {
        msg =
          `${msg} — your key IS an sb_secret_ key, so run the GRANT ALL ... TO service_role SQL snippet in Supabase SQL Editor.`;
      }
    }
    throw new Error(msg);
  }
  return data;
}

/** Supabase sends at most 1000 rows at a time, so a longer list comes in parts. */
async function supaRecords(query) {
  const out = [];
  for (;;) {
    const rows = (await supaFetch(`/rest/v1/iete_records?${query}&select=data&order=created_at.desc,id&limit=1000&offset=${out.length}`)) || [];
    out.push(...rows.map((r) => r.data));
    if (rows.length < 1000) return out;
  }
}

function recordRow(collection, id, value) {
  const kind = value?.kind || String(collection).replace(/^records:/, '');
  const rollRaw = value?.customer?.rollNo || value?.leader?.rollNo || value?.rollNo || '';
  return {
    kind,
    id: String(id),
    status: String(value?.status || ''),
    razorpay_order_id: value?.razorpayOrderId || null,
    payment_id: value?.paymentId || null,
    roll_no_norm: rollRaw ? String(rollRaw).trim().toUpperCase() : null,
    data: value,
    created_at: value?.createdAt || new Date().toISOString(),
    updated_at: value?.updatedAt || new Date().toISOString(),
  };
}

/* ---------------- Redis (Upstash REST) ---------------- */

async function redis(command) {
  const res = await fetch(redisUrl(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${redisToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(`Storage error: ${data.error || res.status}`);
  }
  return data.result;
}

/* ---------------- Local JSON file ---------------- */

const FILE = path.join(process.cwd(), '.data', 'store.json');

function readFile() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return { kv: {}, hash: {} };
  }
}

function writeFile(db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
}

function assertConfigured() {
  if (storageMode() === 'none') throw new StorageNotConfiguredError();
}

/* ---------------- Public KV API ---------------- */

export async function getJSON(key) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    const rows = await supaFetch(
      `/rest/v1/iete_kv?key=eq.${encodeURIComponent(key)}&select=value,expires_at&limit=1`
    );
    const row = rows?.[0];
    if (!row) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return null;
    return row.value ?? null;
  }
  if (mode === 'redis') {
    const raw = await redis(['GET', key]);
    return raw ? JSON.parse(raw) : null;
  }
  return readFile().kv[key] ?? null;
}

export async function setJSON(key, value, ttlSeconds) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    const expires_at = ttlSeconds
      ? new Date(Date.now() + ttlSeconds * 1000).toISOString()
      : null;
    await supaFetch('/rest/v1/iete_kv?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        key,
        value,
        expires_at,
        updated_at: new Date().toISOString(),
      }),
    });
    return;
  }
  if (mode === 'redis') {
    const cmd = ['SET', key, JSON.stringify(value)];
    if (ttlSeconds) cmd.push('EX', String(ttlSeconds));
    await redis(cmd);
    return;
  }
  const db = readFile();
  db.kv[key] = value;
  writeFile(db);
}

/**
 * Saves `value` only when nobody else changed it since it was read: `rev` is the `rev` of what was read,
 * or undefined when there was nothing. Of two people who press a button at the same moment, one gets
 * false. The database decides this, so it also holds when two copies of the server are running.
 */
export async function swapJSON(key, value, rev) {
  assertConfigured();
  const mode = storageMode();
  const next = { ...value, rev: (rev || 0) + 1 };
  if (mode === 'postgres') {
    const row = { value: next, updated_at: new Date().toISOString() };
    const saved = rev
      ? await supaFetch(`/rest/v1/iete_kv?key=eq.${encodeURIComponent(key)}&${encodeURIComponent('value->>rev')}=eq.${rev}&select=key`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(row),
      })
      : await supaFetch('/rest/v1/iete_kv?on_conflict=key&select=key', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
        body: JSON.stringify({ key, ...row, expires_at: null }),
      });
    return saved?.length === 1;
  }
  if (mode === 'redis') {
    const script = "local c=redis.call('GET',KEYS[1]) local r='0' if c then r=tostring(cjson.decode(c).rev) end if r~=ARGV[1] then return 0 end redis.call('SET',KEYS[1],ARGV[2]) return 1";
    return (await redis(['EVAL', script, '1', key, String(rev || 0), JSON.stringify(next)])) === 1;
  }
  const db = readFile();
  if ((db.kv[key]?.rev || 0) !== (rev || 0)) return false;
  db.kv[key] = next;
  writeFile(db);
  return true;
}

export async function del(key) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    await supaFetch(`/rest/v1/iete_kv?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' });
    await supaFetch(`/rest/v1/iete_counters?key=eq.${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }).catch(() => {});
    // Counters are kept in Redis when there is one
    if (hasRedis()) await redis(['DEL', key]).catch(() => {});
    return;
  }
  if (mode === 'redis') {
    await redis(['DEL', key]);
    return;
  }
  const db = readFile();
  delete db.kv[key];
  writeFile(db);
}

/* ---------------- Atomic Counters (Rate Limiting) ---------------- */

export async function incrWithTtl(key, ttlSeconds) {
  assertConfigured();
  // Prefer Redis for high-frequency ephemeral rate-limit counters when configured
  if (hasRedis()) {
    const n = await redis(['INCR', key]);
    if (n === 1) await redis(['EXPIRE', key, String(ttlSeconds)]);
    return n;
  }
  if (hasSupabase()) {
    const n = await supaFetch('/rest/v1/rpc/iete_incr_counter', {
      method: 'POST',
      body: JSON.stringify({ p_key: key, p_ttl_seconds: Math.max(1, Math.round(ttlSeconds)) }),
    });
    return Number(n) || 1;
  }
  const db = readFile();
  const now = Date.now();
  const cur = db.kv[key];
  const fresh = !cur || cur.expires < now;
  db.kv[key] = { n: fresh ? 1 : cur.n + 1, expires: fresh ? now + ttlSeconds * 1000 : cur.expires };
  writeFile(db);
  return db.kv[key].n;
}

export async function getCounter(key) {
  assertConfigured();
  if (hasRedis()) {
    return Number(await redis(['GET', key])) || 0;
  }
  if (hasSupabase()) {
    const rows = await supaFetch(
      `/rest/v1/iete_counters?key=eq.${encodeURIComponent(key)}&select=count,expires_at&limit=1`
    );
    const row = rows?.[0];
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) return 0;
    return Number(row.count) || 0;
  }
  const cur = readFile().kv[key];
  return cur && cur.expires >= Date.now() ? cur.n : 0;
}

/* ---------------- Structured Hash / Record Collections ---------------- */

export async function hset(collection, id, value) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    await supaFetch('/rest/v1/iete_records?on_conflict=kind,id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(recordRow(collection, id, value)),
    });
    return;
  }
  if (mode === 'redis') {
    await redis(['HSET', collection, id, JSON.stringify(value)]);
    return;
  }
  const db = readFile();
  db.hash[collection] = db.hash[collection] || {};
  db.hash[collection][id] = value;
  writeFile(db);
}

export async function hget(collection, id) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    const kind = String(collection).replace(/^records:/, '');
    const rows = await supaFetch(
      `/rest/v1/iete_records?kind=eq.${encodeURIComponent(kind)}&id=eq.${encodeURIComponent(id)}&select=data&limit=1`
    );
    return rows?.[0]?.data ?? null;
  }
  if (mode === 'redis') {
    const raw = await redis(['HGET', collection, id]);
    return raw ? JSON.parse(raw) : null;
  }
  return readFile().hash[collection]?.[id] ?? null;
}

export async function hdel(collection, id) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    const kind = String(collection).replace(/^records:/, '');
    await supaFetch(
      `/rest/v1/iete_records?kind=eq.${encodeURIComponent(kind)}&id=eq.${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    return;
  }
  if (mode === 'redis') {
    await redis(['HDEL', collection, id]);
    return;
  }
  const db = readFile();
  if (db.hash[collection]) delete db.hash[collection][id];
  writeFile(db);
}

export async function hgetall(collection, { limit } = {}) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    const kind = String(collection).replace(/^records:/, '');
    const query = `kind=eq.${encodeURIComponent(kind)}`;
    if (!(Number(limit) > 0)) return supaRecords(query);
    const rows = await supaFetch(`/rest/v1/iete_records?${query}&select=data&order=created_at.desc&limit=${Number(limit)}`);
    return (rows || []).map((r) => r.data);
  }
  if (mode === 'redis') {
    const flat = (await redis(['HGETALL', collection])) || [];
    const out = [];
    for (let i = 0; i < flat.length; i += 2) out.push(JSON.parse(flat[i + 1]));
    return out;
  }
  return Object.values(readFile().hash[collection] || {});
}

/** Records of a collection whose `field` has exactly this value, newest first. */
export async function hfind(collection, field, value) {
  assertConfigured();
  if (storageMode() === 'postgres') {
    const kind = String(collection).replace(/^records:/, '');
    return supaRecords(`kind=eq.${encodeURIComponent(kind)}&${encodeURIComponent(`data->>${field}`)}=eq.${encodeURIComponent(value)}`);
  }
  const list = (await hgetall(collection)).filter((r) => r?.[field] === value);
  return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

/** Deletes a whole collection, such as the messages of one chat. */
export async function hclear(collection) {
  assertConfigured();
  const mode = storageMode();
  if (mode === 'postgres') {
    const kind = String(collection).replace(/^records:/, '');
    await supaFetch(`/rest/v1/iete_records?kind=eq.${encodeURIComponent(kind)}`, { method: 'DELETE' });
    return;
  }
  if (mode === 'redis') {
    await redis(['DEL', collection]);
    return;
  }
  const db = readFile();
  delete db.hash[collection];
  writeFile(db);
}

/* ---------------- Indexed Lookups (Scale-Safe) ---------------- */

/**
 * Finds a single payment record by Razorpay Order ID (used by /api/razorpay-webhook).
 * Instant indexed lookup on Postgres; falls back to scanning payment collections otherwise.
 */
export async function findRecordByOrderId(orderId) {
  assertConfigured();
  const target = String(orderId || '').trim();
  if (!target) return null;

  if (storageMode() === 'postgres') {
    const rows = await supaFetch(
      `/rest/v1/iete_records?razorpay_order_id=eq.${encodeURIComponent(target)}&select=data&limit=1`
    );
    return rows?.[0]?.data ?? null;
  }

  for (const coll of ['records:merch', 'records:membership', 'records:fest', 'records:topup']) {
    const list = await hgetall(coll);
    const match = list.find((r) => r.razorpayOrderId === target);
    if (match) return match;
  }
  return null;
}

/**
 * Checks that `identifier` (ISF ID, IETE HQ ID or roll number) belongs to a paid, not-rejected
 * member whose roll number is `rollNo`. Both must match, so knowing someone else's ID is not enough.
 * Uses the roll number column, so it stays fast on Postgres.
 */
export async function isVerifiedMember({ identifier, rollNo }) {
  assertConfigured();
  const norm = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const wanted = norm(identifier);
  const roll = norm(rollNo);
  if (!wanted || !roll) return false;

  const isMatch = (m) =>
    (m?.status === 'paid' || m?.status === 'confirmed') &&
    m?.hqStatus !== 'rejected' &&
    norm(m.customer?.rollNo) === roll &&
    [m.id, m.ieteMemberId, m.customer?.rollNo].some((v) => norm(v) === wanted);

  if (storageMode() === 'postgres') {
    const asTyped = String(rollNo).trim().toUpperCase().replace(/["\\]/g, '');
    const rolls = [...new Set([asTyped, roll])].map((r) => `"${r}"`).join(',');
    const rows = await supaFetch(
      `/rest/v1/iete_records?kind=in.(active_member,membership)&status=in.(paid,confirmed)&roll_no_norm=in.${encodeURIComponent(`(${rolls})`)}&select=data&limit=20`
    );
    return (rows || []).some((r) => isMatch(r.data));
  }

  const [active, apps] = await Promise.all([
    hgetall('records:active_member'),
    hgetall('records:membership'),
  ]);
  return active.some(isMatch) || apps.some(isMatch);
}

/* ---------------- Object Storage Upload (Supabase CDN) ---------------- */

/** Uploads raw binary image bytes to Supabase Storage and returns its public CDN URL. */
export async function uploadPublicImage({ id, mimeType, bytes }) {
  if (!hasSupabase()) return null;
  const extMap = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  const ext = extMap[mimeType] || 'bin';
  const objectPath = `${id}.${ext}`;
  const bucket = supabaseBucket();

  const res = await fetch(`${supabaseUrl()}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`, {
    method: 'POST',
    headers: {
      ...supaAuthHeaders(),
      'Content-Type': mimeType,
      'x-upsert': 'true',
      'Cache-Control': '31536000',
    },
    body: bytes,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Image storage upload failed (${res.status}): ${errText || 'Check bucket iete-media exists.'}`);
  }

  return `${supabaseUrl()}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
}

/** Deletes a photo from Supabase Storage. Only files in this website's own bucket can be deleted. */
export async function deletePublicImage(url) {
  const folder = `${supabaseUrl()}/storage/v1/object/public/${encodeURIComponent(supabaseBucket())}/`;
  const name = String(url).startsWith(folder) ? String(url).slice(folder.length) : '';
  if (!hasSupabase() || !/^[a-f0-9]{24}\.(jpg|png|webp|gif)$/.test(name)) return;
  const res = await fetch(`${supabaseUrl()}/storage/v1/object/${encodeURIComponent(supabaseBucket())}/${name}`, {
    method: 'DELETE',
    headers: supaAuthHeaders(),
  });
  // Already gone is fine
  if (!res.ok && res.status !== 404 && res.status !== 400) {
    throw new Error(`The photo could not be deleted from storage (${res.status}).`);
  }
}

/** Uploads raw binary video bytes (MP4/WebM/MOV) to Supabase Storage and returns its public CDN URL. */
export async function uploadPublicVideo({ id, mimeType, bytes }) {
  if (!hasSupabase()) return null;
  const extMap = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  };
  const ext = extMap[mimeType] || 'mp4';
  const objectPath = `videos/${id}.${ext}`;
  const bucket = supabaseBucket();

  const res = await fetch(`${supabaseUrl()}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`, {
    method: 'POST',
    headers: {
      ...supaAuthHeaders(),
      'Content-Type': mimeType,
      'x-upsert': 'true',
      'Cache-Control': '31536000',
    },
    body: bytes,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Video storage upload failed (${res.status}): ${errText || 'Check bucket iete-media allows video uploads and file size limit.'}`
    );
  }

  return `${supabaseUrl()}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
}
