/**
 * /api/recruitment – the Executive Board recruitment form, for signed-in students.
 *   GET   – may this student fill it in, and the questions if so
 *   POST  – { answers: { questionId: value } } sends it, once per round
 */
import { route, sendJson, readBody, httpError } from './_lib/http.js';
import { getMemberSession, requireMember } from './_lib/memberAuth.js';
import { recruitmentForm, submitRecruitment } from './_lib/recruitment.js';

export default route(async (req, res) => {
  if (req.method === 'GET') {
    const session = getMemberSession(req);
    return sendJson(res, 200, session ? await recruitmentForm(session.email) : { state: 'signed-out' });
  }
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const session = requireMember(req);
  return sendJson(res, 200, await submitRecruitment(session.email, await readBody(req)));
});
