/**
 * Optional idempotent batch importer: loads data/aishe-colleges.json.gz
 * into Supabase Postgres public.iete_colleges (after running supabase/colleges.sql).
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-colleges.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.resolve(__dirname, '..', 'data', 'aishe-colleges.json.gz');

const rawUrl = String(process.env.SUPABASE_URL || '').trim();
const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!rawUrl || !key) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}
const baseUrl = new URL(rawUrl).origin;
const headers = {
  apikey: key,
  ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
  'Content-Type': 'application/json',
  Prefer: 'resolution=merge-duplicates,return=minimal',
};

const rows = JSON.parse(zlib.gunzipSync(fs.readFileSync(DATA_FILE)).toString('utf8'));
const BATCH = 500;
let done = 0;

for (let i = 0; i < rows.length; i += BATCH) {
  const payload = rows.slice(i, i + BATCH).map(([code, name, state, district, category, host = '']) => ({
    aishe_code: code,
    name,
    state,
    district,
    category,
    website_host: host,
    verified: true,
  }));

  const res = await fetch(`${baseUrl}/rest/v1/iete_colleges?on_conflict=aishe_code`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Batch ${i}-${i + payload.length} failed (${res.status}): ${text}`);
  }
  done += payload.length;
  if (done % 5000 === 0 || done === rows.length) {
    console.log(`Imported ${done.toLocaleString()} / ${rows.length.toLocaleString()} colleges...`);
  }
}

console.log('Done importing AISHE colleges into Supabase Postgres.');
