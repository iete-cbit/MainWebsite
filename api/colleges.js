/**
 * /api/colleges
 *   GET ?q=<query>&limit=12           – Ranked fuzzy search across 71,736 official AISHE institutions
 *   GET ?code=<aisheCode>             – Exact official (or custom) institution lookup
 *   GET ?action=by-email&email=<addr> – Auto-detect college from verified institutional email domain
 *   GET ?action=by-roll&rollNo=<roll> – Non-blocking local roll-number prefix suggestion
 */
import { route, sendJson, httpError, getQuery, clean, clientIp } from './_lib/http.js';
import { incrWithTtl } from './_lib/store.js';
import {
  searchColleges,
  getCollegeByCode,
  findCollegeByEmail,
  findCollegeByRollHint,
} from './_lib/colleges.js';

export default route(async (req, res) => {
  if (req.method !== 'GET') {
    throw httpError(405, 'Method not allowed.');
  }

  const ip = clientIp(req);
  const hits = await incrWithTtl(`college-search-ip:${ip}`, 60).catch(() => 0);
  if (hits > 180) {
    throw httpError(429, 'Too many searches right now. Please pause a second and try again.');
  }

  const { action, q, limit, code, email, rollNo } = getQuery(req);

  if (action === 'by-email') {
    const match = findCollegeByEmail(clean(email, 160));
    return sendJson(res, 200, { match }, { 'Cache-Control': 'no-store' });
  }

  if (action === 'by-roll') {
    const match = findCollegeByRollHint(clean(rollNo, 30));
    return sendJson(res, 200, { match }, { 'Cache-Control': 'no-store' });
  }

  if (code) {
    const college = await getCollegeByCode(clean(code, 30));
    if (!college) throw httpError(404, 'Institution not found.');
    return sendJson(res, 200, { college }, { 'Cache-Control': 'public, max-age=300' });
  }

  const query = clean(q, 120);
  const result = await searchColleges(query, { limit: Number(limit) || 12 });
  return sendJson(
    res,
    200,
    result,
    { 'Cache-Control': query ? 'public, max-age=60' : 'public, max-age=300' }
  );
});
