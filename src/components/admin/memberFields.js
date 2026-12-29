import { choice, date, number, yesNo } from '../../utils/arrange';
import { yearText } from './MemberParts';
import { paidBy, SIZES, studentFields } from './listFields';
import { dueOfRow, STATUS } from './useMembers';

/** What the memberships can be sorted and filtered by, like the other lists in listFields.js. */

const SOURCES = [['website', 'The website'], ['google_form', 'Uploaded form answers'], ['bulk_import', 'Imported members'], ['offline', 'Added by the admin']];
const sourceOf = (r) => {
  const source = (r.app || r.active)?.source;
  return SOURCES.some(([id]) => id === source) ? source : 'website';
};

/** Membership applications and Active members. */
export const memberFields = [
  ...studentFields(yearText),
  choice('status', 'Status', (r) => r.hqStatus, { choices: STATUS }),
  choice('plan', 'Plan', (r) => r.planName),
  number('amount', 'Amount', (r) => r.amount),
  yesNo('paid', 'Payment', (r) => r.isPaid, ['Paid', 'Not paid']),
  paidBy((r) => (r.app || r.active)?.paymentMode),
  yesNo('due', 'Extra to pay', (r) => dueOfRow(r)),
  date('applied', 'Applied on', (r) => r.appliedAt),
  date('process', 'In process since', (r) => r.hqStatus === 'in_process' && r.app?.processingAt ? r.app.processingAt : ''),
  date('accepted', 'Accepted on', (r) => (r.hqStatus === 'accepted' ? r.acceptedAt : '')),
  date('until', 'Valid until', (r) => (r.hqStatus === 'accepted' ? r.expiresAt : ''), { up: true }),
  yesNo('card', 'HQ ID card', (r) => r.cardIssued, ['Issued', 'Pending']),
  yesNo('hqId', 'HQ member ID', (r) => r.ieteMemberId, ['Given', 'Not given']),
  yesNo('photos', 'ID photos', (r) => ['passport', 'aadhaarFront', 'aadhaarBack'].every((slot) => r.app?.kyc?.[slot]), ['All there', 'Some missing']),
  choice('source', 'Came from', sourceOf, { choices: SOURCES }),
  choice('wing', 'Wing', (r) => r.customer?.wing),
  choice('shirt', 'T-shirt size', (r) => r.customer?.tshirtSize, { choices: SIZES }),
];
