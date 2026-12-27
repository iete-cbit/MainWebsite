/**
 * Reads a spreadsheet (.xlsx or .csv) in the browser, and finds the columns of the club's Google Forms
 * and of lists of accepted members. Nothing leaves the browser here: the admin panel sends the rows to the
 * website's own server.
 */
import { toIstMoment } from './sheetDates.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/* ------------------------------------------------------------------ Files to rows of cells */

/** A row of cells that knows its number in the spreadsheet (`at`), where empty rows count too. */
const numbered = (cells, at) => Object.defineProperty(cells, 'at', { value: at });

/** Text of a .csv file or copied cells. Cells in quotes may contain commas and line breaks. */
export function parseCells(text) {
  const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const firstLine = src.slice(0, src.indexOf('\n') < 0 ? undefined : src.indexOf('\n'));
  const delimiter = ['\t', ',', ';'].find((d) => firstLine.includes(d)) || ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let at = 0;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    at++;
    if (row.some(Boolean)) rows.push(numbered(row, at));
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') cell += src[++i];
      else quoted = false;
    } else if (ch === '"' && !cell.trim()) {
      cell = '';
      quoted = true;
    } else if (ch === delimiter) endCell();
    else if (ch === '\n') endRow();
    else cell += ch;
  }
  endRow();
  return rows;
}

/** The files inside a .xlsx, which is a zip: { name: () => text }. */
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This Excel file is damaged. Download it again.');
  const files = {};
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [method, size, nameLength] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true)];
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    files[name] = () => {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const packed = new Blob([bytes.subarray(start, start + size)]);
      return new Response(method === 0 ? packed : packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

const xml = (text) => new DOMParser().parseFromString(text, 'application/xml');
const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
/** Text of a cell, without the reading aids some languages add. */
const textOf = (node) => all(node, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
const columnOf = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;

async function readXlsx(bytes) {
  const files = unzip(bytes);
  const read = async (name) => (files[name] ? xml(await files[name]()) : null);
  const [book, links, shared] = await Promise.all(['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml'].map(read));
  const first = book && all(book, 'sheet')[0];
  const id = first && [...first.attributes].find((a) => a.localName === 'id' && a.name !== 'id')?.value;
  const target = links && all(links, 'Relationship').find((r) => r.getAttribute('Id') === id)?.getAttribute('Target');
  const sheet = await read(target?.startsWith('/') ? target.slice(1) : `xl/${target}`);
  if (!sheet) throw new Error('This Excel file has no sheet that can be read. Save it as .csv and try again.');
  const words = shared ? all(shared, 'si').map(textOf) : [];
  return all(sheet, 'row')
    .map((row, n) => {
      const cells = [];
      all(row, 'c').forEach((c, i) => {
        const type = c.getAttribute('t');
        const value = all(c, 'v')[0]?.textContent ?? '';
        const text = type === 's' ? words[Number(value)] ?? '' : type === 'inlineStr' ? textOf(c) : type || value === '' ? value : String(Number(value));
        cells[c.getAttribute('r') ? columnOf(c.getAttribute('r')) : i] = text.trim();
      });
      return numbered(Array.from(cells, (cell) => cell || ''), Number(row.getAttribute('r')) || n + 1);
    })
    .filter((row) => row.some(Boolean));
}

function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes); // how Excel saves a plain .csv
  }
}

/** Rows of text cells, the first row being the column names. */
export async function readSheetFile(file) {
  if (file.size > MAX_FILE_BYTES) throw new Error('This file is larger than 10 MB. Is it the right one?');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('This is an old or locked Excel file. Save it as .xlsx or .csv and try again.');
  if (/\.(pdf|docx?|png|jpe?g|zip)$/i.test(file.name)) throw new Error('Choose the .xlsx or .csv file of the sheet.');
  return parseCells(decodeText(bytes));
}

/* ------------------------------------------------------------------ Columns of the two forms */

/** Who the answer is from. In both forms. */
const PERSON = [
  ['submittedAt', /^(timestamp|applied on)/],
  ['officialEmail', /^official e-?mail/],
  ['formEmail', /^e-?mail address/],
  ['email', /^(personal )?e-?mail( id)?$/],
  ['name', /^(full )?name$|^name of the student(?!.*a{1,2}dha{1,2}r)|^student name/],
  ['rollNo', /^roll|^hall ?ticket/],
  ['phone', /^(contact|phone|mobile|whatsapp)/],
  ['year', /^year/],
  ['branch', /^branch/],
  ['section', /^section/],
];

const MEMBERSHIP = [
  ...PERSON,
  ['aadharName', /^name.*a{1,2}dha{1,2}r/],
  ['aadhaarBack', /^a{1,2}dha{1,2}r back/],
  ['aadhaar', /^a{1,2}dha{1,2}r (card|front|photo)/],
  ['aadharNumber', /^a{1,2}dha{1,2}r/],
  ['fatherName', /father/],
  ['dob', /birth|^dob/],
  ['address', /address/],
  ['passport', /passport/],
  ['utr', /\butr\b/],
  ['paymentProof', /payment (proof|receipt|screenshot)/],
  ['transactionId', /^transaction/],
];

const simple = (header) => header.toLowerCase().replace(/\s+/g, ' ').trim();

/** { field: column number } for the known columns. */
function findColumns(headers, known) {
  const found = {};
  headers.forEach((header, i) => {
    const field = known.find(([name, looksLike]) => found[name] === undefined && looksLike.test(simple(header)))?.[0];
    if (field) found[field] = i;
  });
  return found;
}

const isMembershipForm = (headers) => headers.some((h) => /a{1,2}dha{1,2}r/.test(simple(h)));
const isRecruitmentForm = (headers) => headers.some((h) => /preference|motivation/.test(simple(h)));

/** The name of the club's form this sheet comes from, or ''. */
export const formOf = (headers = []) => (isMembershipForm(headers) ? 'membership' : isRecruitmentForm(headers) ? 'recruitment' : '');

const links = (cell = '') => cell.match(/https?:\/\/[^\s,]+/g) || [];
/** A question as one line: "Department applying for:\n(1st preference)" → "Department applying for (1st preference)" */
const question = (header) => header.replace(/\s+/g, ' ').replace(/ ?:(?= \(|$)/g, '').replace(/^\(([^()]*)\)$/, '$1').trim();

/* ------------------------------------------------------------------ Lists of accepted members */

export const MEMBERS_TEMPLATE = [
  'name,rollNo,email,phone,branch,year,wing,planName,ieteMemberId,acceptedAt,expiresAt',
  'Sai Charan,160124735042,sai@cbit.ac.in,9876543210,ECE,3rd Year,VLSI & Semiconductor Wing,3rd Year IETE-ISF Membership,ISF-2026-001,2026-08-15,2028-08-15',
  'Ananya Rao,160125735018,ananya@cbit.ac.in,9123456780,ECE,2nd Year,IoT & Robotics Wing,2nd Year IETE-ISF Membership,ISF-2026-002,2026-08-15,2029-08-15',
].join('\n');

const MEMBER_COLUMNS = {
  name: ['name', 'fullname', 'studentname', 'membername'],
  rollNo: ['rollno', 'rollnumber', 'roll', 'htno', 'hallticket', 'idnumber'],
  email: ['email', 'emailid', 'emailaddress', 'mail'],
  phone: ['phone', 'mobile', 'mobilenumber', 'phonenumber', 'contact', 'whatsapp'],
  branch: ['branch', 'dept', 'department'],
  year: ['year', 'studyyear', 'yearofstudy', 'academicyear', 'sem'],
  wing: ['wing', 'primarywing', 'domain'],
  planName: ['plan', 'planname', 'membershipplan', 'tier'],
  ieteMemberId: ['ietememberid', 'ietehqid', 'hqid', 'memberid', 'isfid', 'membershipid'],
  acceptedAt: ['acceptedat', 'accepteddate', 'activatedat', 'activationdate', 'joineddate', 'startdate', 'date'],
  expiresAt: ['expiresat', 'expirydate', 'validuntil', 'validtill', 'enddate', 'expiry'],
  amount: ['amount', 'fee', 'paid'],
};
/** What the columns are when there is no row of column names. */
const MEMBER_ORDER = ['name', 'rollNo', 'email', 'phone', 'branch', 'year', 'ieteMemberId', 'acceptedAt', 'expiresAt'];

const memberColumn = (header) => {
  const name = header.toLowerCase().replace(/[^a-z0-9]/g, '');
  return Object.keys(MEMBER_COLUMNS).find((field) => MEMBER_COLUMNS[field].includes(name));
};

function memberRows(table) {
  const [headers = []] = table;
  if (formOf(headers)) throw new Error('These are the answers of a Google Form. Upload them under Membership applications or EB recruitment.');
  const named = headers.map(memberColumn);
  const hasNames = named.includes('name') || named.includes('rollNo');
  const columns = hasNames ? named : MEMBER_ORDER;
  if (hasNames && !(named.includes('name') && named.includes('rollNo'))) throw new Error('This list needs a column for the name and one for the roll number.');
  const lines = table.slice(hasNames ? 1 : 0);
  if (!lines.length) throw new Error('This list has no members yet.');
  const excelDate = toIstMoment([]);
  return lines.map((line) => {
    const row = { row: line.at };
    columns.forEach((field, i) => {
      if (field && line[i]) row[field] = line[i];
    });
    for (const key of ['acceptedAt', 'expiresAt']) if (/^\d{5}(\.\d+)?$/.test(row[key])) row[key] = excelDate(row[key]).date;
    return row;
  });
}

/* ------------------------------------------------------------------ Sheets to rows for the server */

/**
 * Turns a sheet into rows for the server. kind: the answers of a form, 'membership' or 'recruitment', or
 * 'members' for a list of accepted members. Throws with words for the admin when it is another sheet.
 */
export function formRows(table, kind) {
  if (kind === 'members') return memberRows(table);
  const [headers = [], ...lines] = table;
  const other = formOf(headers);
  if (other && other !== kind) {
    throw new Error(other === 'membership' ? 'This is the membership form. Upload it under Membership applications.' : 'This is the recruitment form. Upload it under EB recruitment.');
  }
  const at = findColumns(headers, kind === 'membership' ? MEMBERSHIP : PERSON);
  if (at.rollNo === undefined || at.name === undefined) {
    throw new Error('This sheet has no column for the name and roll number. The first row must have the questions of the form.');
  }
  if (!lines.length) throw new Error('This sheet has no answers yet.');

  const moment = toIstMoment(lines.flatMap((line) => [line[at.submittedAt], line[at.dob]]));
  const questions = headers.map((header, i) => ({ i, label: question(header) })).filter((q) => q.label && !Object.values(at).includes(q.i));
  return lines.map((line, n) => {
    const row = Object.fromEntries(Object.entries(at).map(([field, i]) => [field, line[i] || '']));
    row.row = line.at || n + 2;
    row.submittedAt = moment(row.submittedAt)?.iso || '';
    if (kind === 'recruitment') return { ...row, answers: questions.map((q) => ({ label: q.label, value: line[q.i] || '' })).filter((a) => a.value) };
    return {
      ...row,
      dob: moment(row.dob)?.date || row.dob || '',
      passport: links(row.passport)[0] || '',
      paymentProof: links(row.paymentProof)[0] || '',
      aadhaar: [...links(row.aadhaar), ...links(row.aadhaarBack)].slice(0, 2),
    };
  });
}
