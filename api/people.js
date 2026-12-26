/**
 * /api/people – someone from Admin → People and their own details on the website
 *   GET   – { signedIn, person, areas }: `person` is null for anyone else
 *   POST  – saves their details (see _lib/people.js)
 */
import { route, sendJson, readBody, httpError } from './_lib/http.js';
import { myDetails, saveMyDetails } from './_lib/people.js';

export default route(async (req, res) => {
  if (req.method === 'GET') return sendJson(res, 200, await myDetails(req));
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  return sendJson(res, 200, await saveMyDetails(req, await readBody(req)));
});
