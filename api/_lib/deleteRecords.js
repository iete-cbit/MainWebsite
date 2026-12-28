/**
 * Deleting records from the lists of the admin panel, with everything that belongs to them.
 * There is no way back, so the screens ask first and say what goes.
 */
import { hdel, hfind, hget } from './store.js';
import { httpError, inGroups } from './http.js';
import { KINDS, collectionFor } from './records.js';
import { deleteKycFile, deletePitchFile } from './gdrive.js';
import { deleteRecruitmentOf } from './interviews.js';
import { deleteMeeting } from './meetings.js';

/** Deletes files from Google Drive. Returns how many are still there. */
async function deleteFiles(files, remove) {
  const results = await Promise.allSettled(files.map((file) => remove(file)));
  return results.filter((r) => r.status === 'rejected' || r.value === false).length;
}

/**
 * A student's membership: the application with its ID photos, the active membership, and their
 * recruitment form, interview and marks. The application goes last, so a delete that stops halfway
 * leaves the student in the list and can be pressed again. `keepFiles`: ids of photos that stay.
 */
export async function deleteMember(id, { keepFiles = new Set() } = {}) {
  const [app, active, copies] = await Promise.all([
    hget(KINDS.membership, id), hget(KINDS.activeMember, id), hfind(KINDS.activeMember, 'applicationId', id),
  ]);
  if (!app && !active && !copies.length) return null;
  await deleteRecruitmentOf(id);
  await Promise.all([...new Set([id, ...copies.map((m) => m.id)])].map((copy) => hdel(KINDS.activeMember, copy)));
  // Uploaded Google Form answers only have links: those photos stay in the Drive folder of the form
  const filesLeft = await deleteFiles(Object.values(app?.kyc || {}).filter((f) => f?.fileId && !keepFiles.has(f.fileId)), deleteKycFile);
  const topups = await hfind(KINDS.topup, 'membershipId', id);
  await Promise.all(topups.map((t) => hdel(KINDS.topup, t.id)));
  await hdel(KINDS.membership, id);
  return { filesLeft };
}

async function deletePlain(kind, id) {
  const rec = await hget(collectionFor(kind), id);
  if (!rec) return null;
  const filesLeft = await deleteFiles(rec.attachments || [], deletePitchFile);
  await hdel(collectionFor(kind), id);
  return { filesLeft };
}

const DELETE = {
  membership: deleteMember,
  active_member: deleteMember,
  fest: (id) => deletePlain('fest', id),
  merch: (id) => deletePlain('merch', id),
  message: (id) => deletePlain('message', id),
  profile: (id) => deletePlain('profile', id),
  feedback: (id) => deletePlain('feedback', id),
  meeting: deleteMeeting,
};

/** → { deleted: [ids], filesLeft }. Records that are already gone are left out of `deleted`. */
export async function deleteRecords(kind, ids) {
  if (!Object.hasOwn(DELETE, String(kind))) throw httpError(400, 'Records of this kind cannot be deleted here.');
  const list = [...new Set((Array.isArray(ids) ? ids : []).map((id) => String(id ?? '')).filter(Boolean))];
  if (!list.length) throw httpError(400, 'Tick at least one record to delete.');
  if (list.length > 200) throw httpError(400, 'Please delete up to 200 records at a time.');
  const results = await inGroups(list, 5, (id) => DELETE[kind](id));
  return {
    deleted: list.filter((_, i) => results[i]),
    filesLeft: results.reduce((sum, r) => sum + (r?.filesLeft || 0), 0),
  };
}
