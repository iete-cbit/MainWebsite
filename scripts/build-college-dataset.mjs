/**
 * Builds the compact, gzipped official AISHE Indian institutions dataset
 * saved at data/aishe-colleges.json.gz (~1.7 MB for 71,700+ institutions).
 *
 * Usage:
 *   node scripts/build-college-dataset.mjs <path-to-all_institutions.json>
 *   (or with no arg to download the latest from arpitagarwala/indian-institutions-data)
 *
 * Tuple format per row (keeps file tiny & loads in ~80 ms):
 *   [aisheCode, NAME_UPPER, stateName, districtName, categoryCode, websiteHost?]
 *   categoryCode: 'U' University, 'C' College, 'S' Standalone, 'R' R&D, 'P' PM Vidyalakshmi
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'data', 'aishe-colleges.json.gz');
const DEFAULT_SOURCE_URL =
  'https://raw.githubusercontent.com/arpitagarwala/indian-institutions-data/main/data/json/all_institutions.json';

const CAT_MAP = {
  universities: 'U',
  colleges: 'C',
  standalones: 'S',
  rnd_institutes: 'R',
  pm_vidyalaxmi: 'P',
};

const FREE_OR_SOCIAL_DOMAINS =
  /(?:^|\.)(gmail\.com|googlemail\.com|yahoo\.(com|co\.in|in)|hotmail\.com|outlook\.com|live\.com|rediffmail\.com|icloud\.com|proton\.me|protonmail\.com|facebook\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|youtube\.com|google\.com|blogspot\.com|wordpress\.com|wixsite\.com)$/;

function titleCaseClean(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  if (s === s.toUpperCase() && s.length > 3) {
    return s
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\b(And|Of|The|In|For|At)\b/g, (m) => m.toLowerCase())
      .replace(/^([a-z])/, (m) => m.toUpperCase());
  }
  return s;
}

function cleanName(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*&\s*/g, ' & ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/[.,;:\s]+$/, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function cleanHost(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim().toLowerCase();
  if (!s || s.includes('@') || s.includes(' ') || /^(na|nil|n\/a|none|null|-+)$/.test(s)) {
    return '';
  }
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0].replace(/\.+$/, '');
  if (!s.includes('.') || s.length < 4 || s.length > 64 || !/^[a-z0-9.-]+$/.test(s)) return '';
  if (FREE_OR_SOCIAL_DOMAINS.test(s)) return '';
  return s;
}

async function loadRawRecords() {
  const inputPath = process.argv[2];
  if (inputPath) {
    console.log(`Reading local AISHE JSON from ${inputPath}...`);
    return JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  }
  console.log(`Downloading AISHE JSON from ${DEFAULT_SOURCE_URL}...`);
  const res = await fetch(DEFAULT_SOURCE_URL);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  return res.json();
}

const raw = await loadRawRecords();
if (!Array.isArray(raw)) throw new Error('Expected JSON array from AISHE source.');

const seen = new Set();
const compact = [];
const counts = {};
let domainCount = 0;

for (const r of raw) {
  const code = String(r.aisheCode || '').trim().toUpperCase();
  const name = cleanName(r.name);
  if (!code || !name || seen.has(code)) continue;
  seen.add(code);

  const state = titleCaseClean(r.stateName);
  const district = titleCaseClean(r.districtName);
  const cat = CAT_MAP[r.institutionCategory] || String(r.institutionCategory || 'C')[0].toUpperCase();
  const host = cleanHost(r.webSite);

  counts[cat] = (counts[cat] || 0) + 1;
  if (host) domainCount++;
  compact.push(host ? [code, name, state, district, cat, host] : [code, name, state, district, cat]);
}

// Stable alphabetical ordering by name then code
compact.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));

const json = JSON.stringify(compact);
const gz = zlib.gzipSync(json, { level: 9 });

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, gz);

console.log(
  `Built ${OUT_FILE}: ${compact.length.toLocaleString()} institutions ` +
    `(${JSON.stringify(counts)}, ${domainCount.toLocaleString()} verified domains) — ` +
    `${(Buffer.byteLength(json) / 1048576).toFixed(2)} MB raw, ${(gz.length / 1048576).toFixed(2)} MB gzip.`
);
