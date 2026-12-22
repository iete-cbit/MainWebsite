/**
 * Official AISHE Indian Institutions Search Engine (71,736 institutions).
 *
 * - Loads data/aishe-colleges.json.gz (1.87 MB) once lazily into memory (~80 ms)
 *   and serves ranked fuzzy / acronym / domain searches in <20 ms with zero
 *   external API dependency.
 * - Merges any self-grown student-added colleges from records:custom_college
 *   (stored via store.js -> Supabase Postgres / Redis / local dev JSON).
 * - Resolves official college email domains (61,000+ domains indexed) and
 *   verified acronyms directly to their real AISHE codes so duplicate names
 *   across states (e.g., CBIT Telangana vs CBIT AP, MGIT Telangana vs MGIT MP)
 *   never collide.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { hget, hset, hgetall } from './store.js';
import { KINDS } from './records.js';
import { CBIT_AISHE_CODE, validateFullCollegeName } from '../../src/utils/collegeValidation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, '..', '..', 'data', 'aishe-colleges.json.gz');

const CATEGORY_LABELS = {
  U: 'University',
  C: 'College',
  S: 'Standalone',
  R: 'R&D Institute',
  P: 'Institute',
};

const STOP_WORDS = new Set([
  'OF', 'AND', 'THE', 'FOR', 'IN', 'AT', 'BY', 'TO', 'A', 'AN',
  'CO', 'ED', 'SHIFT', 'DR', 'SHRI', 'SRI', 'SMT', 'LATE',
]);

/** Curated popular institutions shown immediately before the user types. */
const FEATURED_CODES = [
  'C-25622', // CBIT, Hyderabad (Gandipet)
  'C-19793', // MGIT, Hyderabad
  'U-0027',  // Osmania University, Hyderabad
  'U-0017',  // JNTU Hyderabad
  'C-19667', // VNR Vignana Jyothi, Hyderabad
  'C-26162', // Vasavi College of Engineering, Hyderabad
  'C-19534', // GRIET, Hyderabad
  'C-19607', // CVR College of Engineering, Hyderabad
  'C-19946', // KMIT, Hyderabad
  'U-0014',  // IIIT Hyderabad
  'U-0013',  // IIT Hyderabad
  'U-0025',  // NIT Warangal
];

/**
 * Verified acronym / shortcut / common-misspelling -> AISHE code(s).
 * Every code below was verified against the live AISHE directory.
 */
const ALIAS_TO_CODES = {
  CBIT: ['C-25622', 'C-26867'],
  'CBIT HYD': ['C-25622'],
  'CBIT HYDERABAD': ['C-25622'],
  'CBIT GANDIPET': ['C-25622'],
  'CHAITHANYA BHARATHI INSTITUTE OF TECHNOLOGY': ['C-25622'],
  'CHAITANYA BHARATI INSTITUTE OF TECHNOLOGY': ['C-25622'],
  MGIT: ['C-19793'],
  'MGIT HYD': ['C-19793'],
  'MGIT HYDERABAD': ['C-19793'],
  'MAHATHMA GANDHI INSTITUTE OF TECHNOLOGY': ['C-19793'],
  OU: ['U-0027', 'C-61514'],
  'OU HYD': ['U-0027'],
  'OSMANIA UNIVERISTY': ['U-0027'],
  'OSMANIA UNIVESITY': ['U-0027'],
  'OSMANIA UNIVERCITY': ['U-0027'],
  OUCE: ['C-61514'],
  UCEOU: ['C-61514'],
  JNTU: ['U-0017', 'C-19913'],
  JNTUH: ['U-0017', 'C-19913'],
  JNTUHCEH: ['C-19913'],
  'JNTU HYD': ['U-0017', 'C-19913'],
  'JNTU HYDERABAD': ['U-0017', 'C-19913'],
  VNR: ['C-19667'],
  VJIET: ['C-19667'],
  VNRVJIET: ['C-19667'],
  'VNR VJIET': ['C-19667'],
  'VALLURUPALLI NAGESWARA RAO VIGNANA JYOTHI INSTITUTE OF SCIENCE AND TECHNOLOGY': ['C-19667'],
  GRIET: ['C-19534'],
  'GOKARAJU RANGARAJU': ['C-19534'],
  CVR: ['C-19607'],
  KMIT: ['C-19946'],
  NGIT: ['C-58754'],
  MVSR: ['C-25615'],
  MVSREC: ['C-25615'],
  'MATURI VENKATA SUBBA RAO': ['C-25615'],
  VASAVI: ['C-26162'],
  VCE: ['C-26162'],
  MJCET: ['C-25464'],
  SNIST: ['C-19951'],
  SREENIDHI: ['C-19951', 'U-1363'],
  'SREENIDHI INSTITUTE OF SCIENCE AND TECHNOLOGY': ['C-19951'],
  VARDHAMAN: ['C-19650'],
  VMEG: ['C-19650'],
  IARE: ['C-19706'],
  BVRIT: ['C-19569'],
  BVRITH: ['C-48145'],
  GNITS: ['C-19707'],
  CMRCET: ['C-19735'],
  MLRIT: ['C-19753'],
  GCET: ['C-19593'],
  GEETHANJALI: ['C-19593'],
  'GEETHANJALI COLLEGE OF ENGINEERING AND TECHNOLOGY': ['C-19593'],
  KITSW: ['C-27400'],
  KITS: ['C-27400'],
  DCET: ['C-25435'],
  STANLEY: ['C-25820'],
  ANURAG: ['C-19509'],
  MU: ['U-1119'],
  MAHINDRA: ['U-1119'],
  IIIT: ['U-0014'],
  IIITH: ['U-0014'],
  'IIIT HYD': ['U-0014'],
  'IIIT HYDERABAD': ['U-0014'],
  IIT: ['U-0013'],
  IITH: ['U-0013'],
  'IIT HYD': ['U-0013'],
  'IIT HYDERABAD': ['U-0013'],
  IITB: ['U-0306'],
  'IIT BOMBAY': ['U-0306'],
  NIT: ['U-0025'],
  NITW: ['U-0025'],
  'NIT WARANGAL': ['U-0025'],
  BITS: ['C-55231'],
  'BITS HYD': ['C-55231'],
  'BITS HYDERABAD': ['C-55231'],
  VIT: ['U-0490', 'C-49441', 'U-0945'],
  SRM: ['U-0473'],
};

/** Verified local roll-number prefixes (non-blocking suggestion hint only). */
const ROLL_PREFIX_HINTS = [
  { prefix: '1601', aisheCode: CBIT_AISHE_CODE }, // CBIT Gandipet, Hyderabad
  { prefix: '1602', aisheCode: 'C-26162' },       // Vasavi College of Engineering
  { prefix: '1604', aisheCode: 'C-25464' },       // Muffakham Jah College of Engineering & Technology
  { prefix: '1605', aisheCode: 'C-25615' },       // MVSR Engineering College
  { prefix: '1606', aisheCode: 'C-25820' },       // Stanley College of Engineering & Technology for Women
  { prefix: '1608', aisheCode: 'C-25435' },       // Deccan College of Engineering & Technology
];

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in',
  'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com',
  'me.com', 'proton.me', 'protonmail.com', 'rediffmail.com', 'aol.com',
  'zoho.com', 'ymail.com', 'mail.com',
]);

let indexCache = null;
let customCache = { at: 0, list: [] };
const CUSTOM_CACHE_MS = 30_000;

function normalizeText(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function makeInitials(normName) {
  return normName
    .split(' ')
    .filter((w) => w && !STOP_WORDS.has(w))
    .map((w) => w[0])
    .join('');
}

function entryToDto(e) {
  return {
    aisheCode: e.code,
    name: e.name,
    state: e.state,
    district: e.district,
    category: e.cat,
    categoryLabel: CATEGORY_LABELS[e.cat] || 'Institution',
    host: e.host || '',
    verified: e.verified !== false,
  };
}

function loadIndex() {
  if (indexCache) return indexCache;
  const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(DATA_PATH)).toString('utf8'));
  const entries = new Array(raw.length);
  const byCode = new Map();
  const byHost = new Map();
  const byNormName = new Map();

  for (let i = 0; i < raw.length; i++) {
    const [code, name, state = '', district = '', cat = 'C', host = ''] = raw[i];
    const norm = normalizeText(name);
    const locNorm = normalizeText(`${district} ${state}`);
    const initials = makeInitials(norm);
    const entry = {
      code,
      name,
      state,
      district,
      cat,
      host: host || '',
      norm,
      compact: norm.replace(/\s+/g, ''),
      locNorm,
      initials,
      verified: true,
      isTelanganaOrAp: state === 'Telangana' || state === 'Andhra Pradesh',
      isPriorityCat: cat === 'U' || cat === 'C',
    };
    entries[i] = entry;
    byCode.set(code, entry);

    if (host) {
      let arr = byHost.get(host);
      if (!arr) { arr = []; byHost.set(host, arr); }
      arr.push(entry);
    }
    let nameArr = byNormName.get(norm);
    if (!nameArr) { nameArr = []; byNormName.set(norm, nameArr); }
    nameArr.push(entry);
  }

  indexCache = { entries, byCode, byHost, byNormName };
  return indexCache;
}

async function getCustomColleges() {
  const now = Date.now();
  if (now - customCache.at < CUSTOM_CACHE_MS) return customCache.list;
  try {
    const stored = await hgetall(KINDS.customCollege);
    const list = (stored || [])
      .filter((r) => r && r.aisheCode && r.name)
      .map((r) => {
        const norm = normalizeText(r.name);
        return {
          code: String(r.aisheCode).toUpperCase(),
          name: String(r.name).toUpperCase(),
          state: String(r.state || ''),
          district: String(r.district || ''),
          cat: 'C',
          host: '',
          norm,
          compact: norm.replace(/\s+/g, ''),
          locNorm: normalizeText(`${r.district || ''} ${r.state || ''}`),
          initials: makeInitials(norm),
          verified: Boolean(r.verified),
          isTelanganaOrAp: r.state === 'Telangana' || r.state === 'Andhra Pradesh',
          isPriorityCat: true,
        };
      });
    customCache = { at: now, list };
    return list;
  } catch {
    return customCache.list;
  }
}

function bigramSet(str) {
  const s = ` ${str} `;
  const set = new Set();
  for (let i = 0; i < s.length - 1; i++) {
    set.add(s.slice(i, i + 2));
  }
  return set;
}

function diceSimilarity(aSet, bStr) {
  if (!bStr || bStr.length < 2) return 0;
  const bSet = bigramSet(bStr);
  let overlap = 0;
  for (const bg of aSet) {
    if (bSet.has(bg)) overlap++;
  }
  return (2 * overlap) / (aSet.size + bSet.size);
}

/** Fast regional preference on pure ranking ties so Hyderabad students see relevant campuses first. */
function tieBonus(e) {
  let b = 0;
  if (e.code === CBIT_AISHE_CODE) b += 18;
  if (FEATURED_CODES.includes(e.code)) b += 14;
  if (e.isTelanganaOrAp) b += 6;
  if (e.cat === 'U') b += 5;
  else if (e.cat === 'C') b += 3;
  if (e.host) b += 2;
  return b;
}

export function getFeaturedColleges() {
  const { byCode } = loadIndex();
  return FEATURED_CODES.map((code) => byCode.get(code)).filter(Boolean).map(entryToDto);
}

export async function getCollegeByCode(aisheCode) {
  const code = String(aisheCode || '').trim().toUpperCase();
  if (!code) return null;
  const { byCode } = loadIndex();
  const hit = byCode.get(code);
  if (hit) return entryToDto(hit);

  if (code.startsWith('CUSTOM-')) {
    const rec = await hget(KINDS.customCollege, code);
    if (rec && rec.name) {
      return {
        aisheCode: code,
        name: String(rec.name).toUpperCase(),
        state: String(rec.state || ''),
        district: String(rec.district || ''),
        category: 'C',
        categoryLabel: 'College',
        host: '',
        verified: Boolean(rec.verified),
      };
    }
  }
  return null;
}

export function findExactCollegesByName(rawName) {
  const norm = normalizeText(rawName);
  if (!norm) return [];
  const { byNormName } = loadIndex();
  const hits = byNormName.get(norm) || [];
  return hits.map(entryToDto);
}

export function findCollegeByEmail(email) {
  const raw = String(email || '').trim().toLowerCase();
  const at = raw.indexOf('@');
  if (at === -1) return null;
  let host = raw.slice(at + 1).trim();
  if (!host || !host.includes('.') || FREE_EMAIL_DOMAINS.has(host)) return null;

  const { byHost } = loadIndex();
  // Try exact host first, then strip subdomains (e.g. students.cbit.ac.in -> cbit.ac.in)
  const parts = host.split('.');
  for (let i = 0; i <= parts.length - 2; i++) {
    const candidate = parts.slice(i).join('.');
    if (FREE_EMAIL_DOMAINS.has(candidate)) break;
    if (candidate === 'ac.in' || candidate === 'edu.in' || candidate === 'org.in' || candidate === 'co.in') break;
    const matches = byHost.get(candidate);
    if (matches && matches.length > 0) {
      const best = [...matches].sort((a, b) => tieBonus(b) - tieBonus(a))[0];
      return entryToDto(best);
    }
  }
  return null;
}

export function findCollegeByRollHint(rollNo) {
  const norm = String(rollNo || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (norm.length < 6) return null;
  const { byCode } = loadIndex();
  for (const hint of ROLL_PREFIX_HINTS) {
    if (norm.startsWith(hint.prefix)) {
      const entry = byCode.get(hint.aisheCode);
      if (entry) return entryToDto(entry);
    }
  }
  return null;
}

/**
 * Ranks all 71,736 official AISHE institutions + custom entries for `rawQuery`.
 * Handles shortcuts (`MGIT`, `VNR`), domain names (`mgit.ac.in`), partial names,
 * district/state words, and spelling mistakes (`osmania univeristy`).
 */
export async function searchColleges(rawQuery, { limit = 12 } = {}) {
  const max = Math.max(1, Math.min(30, Number(limit) || 12));
  const cleaned = String(rawQuery || '').trim();
  const qNorm = normalizeText(cleaned);

  if (!qNorm) {
    return {
      query: '',
      results: getFeaturedColleges().slice(0, max),
      featured: true,
    };
  }

  const { entries, byCode, byHost } = loadIndex();
  const customList = await getCustomColleges();
  const qCompact = qNorm.replace(/\s+/g, '');
  const qTokens = qNorm.split(' ').filter((t) => t.length > 0);
  const contentTokens = qTokens.filter((t) => !STOP_WORDS.has(t));
  const searchTokens = contentTokens.length > 0 ? contentTokens : qTokens;
  const qLowerHost = cleaned.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];

  const scores = new Map();
  const addScore = (entry, score) => {
    const prev = scores.get(entry.code);
    if (!prev || score > prev.score) {
      scores.set(entry.code, { entry, score });
    }
  };

  // 1. Direct alias / shortcut / misspelling map hit
  const aliasCodes = ALIAS_TO_CODES[qNorm] || ALIAS_TO_CODES[qCompact] || null;
  if (aliasCodes) {
    aliasCodes.forEach((code, idx) => {
      const entry = byCode.get(code);
      if (entry) addScore(entry, 500 - idx * 8 + tieBonus(entry) * 0.1);
    });
  }

  // 2. Direct domain match (e.g. "mgit.ac.in" or "vnrvjiet.ac.in")
  if (qLowerHost.includes('.')) {
    const hostHits = byHost.get(qLowerHost);
    if (hostHits) {
      hostHits.forEach((entry) => addScore(entry, 440 + tieBonus(entry)));
    }
  }

  const scanList = customList.length > 0 ? [...customList, ...entries] : entries;

  // 3. Fast linear pass across all 71,736 names (typically 6–18 ms in V8)
  const useFuzzy = qNorm.length >= 6 && scores.size < max;
  const qBigrams = useFuzzy ? bigramSet(qNorm) : null;
  const firstToken = searchTokens[0];
  const fuzzyFloor = qNorm.length >= 12 ? 0.62 : 0.72;

  for (let i = 0; i < scanList.length; i++) {
    const e = scanList[i];
    if (e.norm === qNorm) {
      addScore(e, 460 + tieBonus(e));
      continue;
    }

    if (e.norm.startsWith(qNorm)) {
      addScore(e, 340 + tieBonus(e) - Math.min(40, e.norm.length * 0.15));
      continue;
    }

    if (qCompact.length >= 3 && qCompact.length <= 8 && e.initials === qCompact) {
      addScore(e, 260 + tieBonus(e));
      continue;
    }

    if (e.host && qCompact.length >= 3 && e.host.startsWith(qCompact)) {
      addScore(e, 250 + tieBonus(e));
      continue;
    }

    // All meaningful tokens present (in name or location)
    let matchedInName = 0;
    let allPresent = true;
    for (let t = 0; t < searchTokens.length; t++) {
      const tok = searchTokens[t];
      if (e.norm.includes(tok)) {
        matchedInName++;
      } else if (!e.locNorm.includes(tok)) {
        allPresent = false;
        break;
      }
    }

    if (allPresent) {
      const prefixHits = searchTokens.filter((t) => e.norm.startsWith(t) || e.norm.includes(` ${t}`)).length;
      const base = matchedInName === searchTokens.length ? 210 : 165;
      addScore(e, base + prefixHits * 10 + tieBonus(e) - Math.min(35, e.norm.length * 0.12));
      continue;
    }

    // Substring match when multi-word token slightly misses (keeps typo handling crisp)
    if (searchTokens.length === 1 && firstToken.length >= 4 && e.compact.includes(firstToken)) {
      addScore(e, 140 + tieBonus(e) - Math.min(30, e.norm.length * 0.1));
      continue;
    }

    // Lightweight typo-tolerant Dice similarity only when few exact hits exist
    if (useFuzzy && qBigrams && e.norm.length >= 5) {
      // Cheap length & first-letter prefilter keeps fuzzy scan blazingly fast
      if (Math.abs(e.norm.length - qNorm.length) > Math.max(8, Math.floor(qNorm.length * 0.45))) continue;
      if (e.norm[0] !== qNorm[0] && e.norm[1] !== qNorm[1]) continue;
      const sim = diceSimilarity(qBigrams, e.norm);
      if (sim >= fuzzyFloor) {
        addScore(e, 90 + sim * 100 + tieBonus(e) * 0.4);
      }
    }
  }

  // Fallback second-pass fuzzy search if 0 matches found from strict pass (catches heavy typos like "osmania univeristy")
  if (scores.size === 0 && qNorm.length >= 5) {
    const fbBigrams = bigramSet(qNorm);
    const fbFloor = qNorm.length >= 12 ? 0.56 : 0.58;
    for (let i = 0; i < scanList.length; i++) {
      const e = scanList[i];
      if (e.norm.length < 5) continue;
      if (Math.abs(e.norm.length - qNorm.length) > Math.max(10, Math.floor(qNorm.length * 0.5))) continue;
      const sim = diceSimilarity(fbBigrams, e.norm);
      if (sim >= fbFloor) {
        addScore(e, 70 + sim * 120 + tieBonus(e) * 0.35);
      }
    }
  }

  const ranked = [...scores.values()]
    .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
    .slice(0, max)
    .map((x) => entryToDto(x.entry));

  return {
    query: cleaned,
    results: ranked,
    featured: false,
  };
}

/**
 * Registers a brand-new unlisted college into records:custom_college so future
 * students can pick it in 1 click and admins can review it later.
 */
export async function registerCustomCollege(rawName, { createdBy = '' } = {}) {
  const check = validateFullCollegeName(rawName);
  if (!check.ok) {
    const err = new Error(check.error);
    err.status = 400;
    throw err;
  }

  // If it uniquely matches an existing official AISHE entry, reuse that official code!
  const exact = findExactCollegesByName(check.value);
  if (exact.length === 1) {
    return exact[0];
  }

  const norm = normalizeText(check.value);
  const code = `CUSTOM-${crypto.createHash('sha256').update(norm).digest('hex').slice(0, 8).toUpperCase()}`;
  const existing = await hget(KINDS.customCollege, code);
  if (existing) {
    return {
      aisheCode: code,
      name: String(existing.name).toUpperCase(),
      state: String(existing.state || ''),
      district: String(existing.district || ''),
      category: 'C',
      categoryLabel: 'College',
      host: '',
      verified: Boolean(existing.verified),
    };
  }

  const now = new Date().toISOString();
  const rec = {
    id: code,
    kind: 'custom_college',
    aisheCode: code,
    name: check.value,
    state: '',
    district: '',
    verified: false,
    status: 'pending',
    createdBy: String(createdBy || '').toLowerCase(),
    createdAt: now,
    updatedAt: now,
  };
  await hset(KINDS.customCollege, code, rec);
  customCache.at = 0; // invalidate cache so it shows up immediately

  return {
    aisheCode: code,
    name: check.value,
    state: '',
    district: '',
    category: 'C',
    categoryLabel: 'College',
    host: '',
    verified: false,
  };
}
