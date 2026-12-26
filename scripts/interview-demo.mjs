/**
 * npm run demo:interview
 *
 * A complete EB interview on this computer, with made-up people: 5 team heads with their dashboards,
 * 5 other panel members and a candidate, all in one video call. Browsers in the background play all
 * eleven, and you can take the place of any of them from the page this prints, or sign in as them on
 * the demo's own login page (the login codes are printed here instead of being emailed). One more
 * student has not sent the recruitment form yet, so you can try that too.
 *
 * It never touches the real website: its data is a new folder (.data/interview-demo) that is
 * emptied at every start, it uses no keys from .env, and it sends no emails. The call itself runs on
 * the same free video service as real interviews (kMeet), so it needs the internet.
 *
 * Needs Edge or Chrome for the people in the background (--alone starts without them).
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shownName } from '../src/components/interview/useCallWindow.js';
import { DEFAULT_POSITIONS, TEAMS, TEAM_NAMES, interviewPanel, officialForm } from '../src/utils/interviewPanel.js';
import { DEFAULT_QUESTIONS } from '../src/utils/recruitment.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const option = (name, usual) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] || usual;
const PORT = Number(option('port', 4600));
const PAGE_PORT = PORT + 1;
const DATA = path.join(ROOT, '.data', `interview-demo${option('name', '').replace(/[^a-z0-9-]/gi, '')}`); // emptied at every start
const PASSWORD = 'demo-interview';
const children = [];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* ------------------------------------------------------------------ Made-up people */

const PANEL = [
  ['Asha Rao', 'Technical Head'], ['Rohit Menon', 'Design Head'], ['Sneha Iyer', 'PR Head'],
  ['Kiran Das', 'Media Head'], ['Meera Nair', 'Events & Finance Head'],
  ['Arjun Varma', 'Chairperson'], ['Divya Shah', 'Vice Chairperson'], ['Nikhil Jain', 'General Secretary'],
  ['Pooja Reddy', 'Joint Secretary'], ['Farhan Ali', 'IETE Representative'],
].map(([name, title], i) => ({
  id: `demo-${i + 1}`, name, title, roleType: 'Core Committee', email: `${name.split(' ')[0].toLowerCase()}@demo.invalid`,
  batch: '', org: 'CBIT IETE-ISF', wing: '', initials: name.split(' ').map((w) => w[0]).join(''),
  avatarColor: 'from-iete-600 to-iete-950', availability: '', topics: [], bio: '', linkedin: '', instagram: '', github: '',
}));
const HEADS = interviewPanel({ directory: PANEL }).filter((p) => p.isHead);
const CANDIDATES = ['Riya Sharma', 'Aditya Kulkarni', 'Lakshmi Prasad', 'Imran Khan', 'Tanvi Joshi', 'Varun Goud', 'Nisha Patel', 'Sai Teja', 'Harini Raju', 'Dev Mehta', 'Kavya Sri', 'Manoj Kumar'];

/** An accepted second-year member who has not sent the recruitment form yet, to try it out. */
const NEW_STUDENT = { name: 'Ishaan Verma', email: 'student@demo.invalid' };

const ANSWERS = {
  why: 'I helped at two club events in my first year and want to plan one from start to end.',
  skills: 'Posters in Canva, basic video editing, and hosting.',
  idea: 'A short project showcase every month, open to all branches.',
};

/**
 * Every candidate is an accepted second-year member who sent the recruitment form.
 * The first candidate is being interviewed now, two come later, two have no time yet, and the others
 * are already scored, to fill the ranking (only the Technical Head still owes one evaluation).
 */
const LATER = { 1: 70, 2: 24 * 60 }; // minutes from now
const NO_TIME = [3, 4];
function demoData() {
  const year = new Date().getFullYear();
  const round = `${year}–${String(year + 1).slice(2)}`;
  const key = `${year}-${String(year + 1).slice(2)}`;
  const hash = { 'records:membership': {}, 'records:recruitment': {}, 'records:interview': {}, 'records:evaluation': {} };
  const member = (id, customer, now) => {
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60000).toISOString();
    hash['records:membership'][id] = { id, kind: 'membership', status: 'paid', hqStatus: 'accepted', amount: 0, planName: 'Demo membership', customer, createdAt: now, paidAt: now, appliedAt: now, acceptedAt: now, expiresAt };
  };
  CANDIDATES.forEach((name, i) => {
    const id = `DEMO-${String(i + 1).padStart(2, '0')}`;
    const interviewId = `${key}__${id}`;
    const now = new Date().toISOString();
    const minutesFromNow = i ? LATER[i] || -(CANDIDATES.length - i) * 50 : -1;
    const slotAt = new Date(Date.now() + minutesFromNow * 60000).toISOString();
    const customer = { name, rollNo: `1601247350${String(i + 1).padStart(2, '0')}`, email: `candidate${i + 1}@demo.invalid`, phone: '', year: '2nd Year', branch: 'ECE', section: '', wing: '' };
    member(id, customer, now);
    const chosen = { 'team-1': TEAM_NAMES[i % 5], 'team-2': TEAM_NAMES[(i + 2) % 5], ...ANSWERS };
    const answers = DEFAULT_QUESTIONS.filter((q) => chosen[q.id]).map((q) => ({ id: q.id, label: q.label, type: q.type, value: chosen[q.id] }));
    hash['records:recruitment'][interviewId] = {
      id: interviewId, kind: 'recruitment', round: key, candidateId: id, status: 'submitted', customer, planName: 'Demo membership', answers, submittedAt: now, createdAt: now,
    };
    if (NO_TIME.includes(i)) return;
    hash['records:interview'][interviewId] = {
      id: interviewId, kind: 'interview', round: key, candidateId: id, source: 'application', customer, planName: 'Demo membership', appliedAt: now,
      status: 'scheduled', slotAt, minutes: i ? 45 : 60, room: `demo-${crypto.randomBytes(9).toString('base64url')}`, scores: {}, ebStatus: '', createdAt: now, updatedAt: now,
    };
    if (minutesFromNow > -10) return;
    HEADS.forEach((p, h) => {
      if (i === CANDIDATES.length - 1 && p.teamId === 'technical') return;
      const form = officialForm(TEAMS.find((t) => t.id === p.teamId));
      const marks = Object.fromEntries(form.map((q, k) => [q.id, 2 + ((i * 3 + h * 2 + k * 5) % 7) / 2]));
      const evaluationId = `${interviewId}__${p.teamId}__${p.id}`;
      const best = (i + (h % 3 ? 0 : h)) % 5;
      hash['records:evaluation'][evaluationId] = {
        id: evaluationId, kind: 'evaluation', interviewId, round: key, candidateId: id, personId: p.id, by: p.name, title: p.title,
        forTeam: p.teamId, form, marks, comment: '', team: TEAM_NAMES[best], position: i % 3 ? DEFAULT_POSITIONS[best] : DEFAULT_POSITIONS[5], createdAt: now, updatedAt: now,
      };
    });
  });
  member('DEMO-NEW', { name: NEW_STUDENT.name, rollNo: '160124735099', email: NEW_STUDENT.email, phone: '', year: '2nd Year', branch: 'ECE', section: '', wing: '' }, new Date().toISOString());
  return { kv: { 'interviews:settings': { round }, 'site:content': { content: { directory: PANEL }, updatedAt: new Date().toISOString() } }, hash };
}

/* ------------------------------------------------------------------ Starting everything */

function run(file, args, options = {}) {
  const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  child.log = '';
  const keep = (d) => { child.log = (child.log + d).slice(-20000); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  children.push(child);
  return child;
}

async function untilReady(url, child, what) {
  for (let i = 0; i < 100; i += 1) {
    if (child.exitCode !== null) break;
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await wait(150);
  }
  throw new Error(`${what} did not start.\n${child.log.slice(-1500)}`);
}

function stop(code = 0) {
  children.forEach((c) => c.kill());
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

const system = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LOCALAPPDATA'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));

/** `onCode` hears whose login code the website made. */
async function startSite(onCode) {
  const env = { ...system, PORT: String(PORT), ADMIN_PASSWORD: PASSWORD };
  const child = run(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: DATA, env });
  child.stdout.on('data', (d) => {
    for (const [, email, code] of String(d).matchAll(/OTP for (\S+): (\d{6})/g)) onCode(email, code);
  });
  await untilReady(`http://localhost:${PORT}/healthz`, child, 'The website');
}

/** Each person gets an address of their own (demo-1.localhost), so one browser can be all of them. */
async function personalLinks() {
  const call = (action, body, cookie = '') =>
    fetch(`http://localhost:${PORT}/api/admin?action=${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const cookie = (await call('login', { password: PASSWORD })).headers.get('set-cookie').split(';')[0];
  const people = [];
  for (const p of PANEL) {
    const { link } = await (await call('interview-panel-link', { personId: p.id, how: 'copy' }, cookie)).json();
    const token = link.split('#')[1];
    people.push({ ...p, role: HEADS.some((h) => h.id === p.id) ? 'head' : 'panel', home: `http://${p.id}.localhost:${PORT}/interview#${token}` });
  }
  return [{ id: 'candidate', name: CANDIDATES[0], title: 'Candidate', role: 'candidate', email: 'candidate1@demo.invalid', home: `http://candidate.localhost:${PAGE_PORT}/enter` }, ...people];
}

/** The student-portal sign-in of a made-up student; it is valid only with the demo's own password. */
function cookieLineFor(password, email) {
  const secret = crypto.createHash('sha256').update(`iete-member-session:${password}`).digest('hex');
  const body = Buffer.from(JSON.stringify({ email, rollNo: '', exp: Date.now() + 86400000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `iete_member=${body}.${signature}; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax`;
}

/** Pressing a button takes that person out of the background, so nobody is in the call twice. */
function startPage(people, takePlace) {
  const row = (p) => `<li><span><b>${p.name}</b><br>${p.title.replace('&', '&amp;')}<br><small>${p.email}</small></span><a href="/as/${p.id}" target="_blank">${p.role === 'head' ? 'Dashboard of' : 'Open as'} ${p.name.split(' ')[0]}</a></li>`;
  const group = (title, role) => `<h2>${title}</h2><ul>${people.filter((p) => p.role === role).map(row).join('')}</ul>`;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Interview demo</title><style>
body{font:16px/1.5 system-ui;margin:0 auto;padding:1.5rem 1rem 3rem;max-width:46rem;color:#05053a}h1{font-size:1.5rem}h2{font-size:1.05rem;margin:1.5rem 0 .4rem}ul{list-style:none;margin:0;padding:0;border:1px solid #dde}li{display:flex;gap:.6rem;align-items:center;padding:.6rem .9rem}li+li{border-top:1px solid #dde}li span{flex:1}a{background:#0304d2;color:#fff;text-decoration:none;font-weight:600;padding:.55rem .9rem;border-radius:.5rem}a.plain{background:none;color:#0304d2;padding:0}small{color:#555}</style>
<h1>EB interview demo</h1><p>${process.argv.includes('--alone') ? 'Press a button to join as that person.' : "All eleven people are already in the call, played by the computer. Press a button to take someone's place, then press Join Interview."} Open several to be several people.</p>
<p>To try the real login: open <a class="plain" href="http://localhost:${PORT}/login" target="_blank">the login page</a> and type one of the emails below. The code appears in the terminal.</p>
${group('Candidate', 'candidate')}
<h2>Student who can fill in the recruitment form</h2><ul><li><span><b>${NEW_STUDENT.name}</b><br>Accepted member, second year<br><small>${NEW_STUDENT.email}</small></span><a href="http://student.localhost:${PAGE_PORT}/enter-student" target="_blank">Open as ${NEW_STUDENT.name.split(' ')[0]}</a></li></ul><p>After you send the form, this student appears under To schedule in the admin panel and on the heads' dashboards.</p>
${group('Team heads: they evaluate', 'head')}${group('Other panel members: they only ask questions', 'panel')}
<h2>Recruitment team</h2><p><a href="http://localhost:${PORT}/admin?tab=recruitment" target="_blank">Open the admin panel</a> &nbsp; Password: <b>${PASSWORD}</b></p><p>Interview times, scores, ranking and teams are in EB recruitment. Memberships are accepted in Membership applications.</p></html>`;
  http
    .createServer(async (req, res) => {
      const person = people.find((p) => req.url === `/as/${p.id}`);
      if (person) {
        await takePlace(person.id).catch(() => {});
        res.writeHead(302, { Location: person.home });
        res.end();
        return;
      }
      if (req.url === '/enter') {
        res.writeHead(302, { 'Set-Cookie': cookieLineFor(PASSWORD, 'candidate1@demo.invalid'), Location: `http://candidate.localhost:${PORT}/interview/DEMO-01` });
        res.end();
        return;
      }
      if (req.url === '/enter-student') {
        res.writeHead(302, { 'Set-Cookie': cookieLineFor(PASSWORD, NEW_STUDENT.email), Location: `http://student.localhost:${PORT}/login` });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
    })
    .listen(PAGE_PORT, 'localhost');
}

/* ------------------------------------------------------------------ The people in the background */

function findBrowser() {
  const at = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  return [
    ...at.flatMap((d) => [`${d}/Microsoft/Edge/Application/msedge.exe`, `${d}/Google/Chrome/Application/chrome.exe`]),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  ].find((f) => fs.existsSync(f));
}

/** What the first panel member's page is told when it joins: where the call is. It also lets the candidate in. */
async function openCall(people) {
  const post = (action, body, cookie = '') =>
    fetch(`http://localhost:${PORT}/api/interview?action=${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const signedIn = await post('link', { token: people[1].home.split('#in=')[1] });
  return (await (await post('join', { id: 'DEMO-01' }, signedIn.headers.get('set-cookie').split(';')[0])).json()).call;
}

/**
 * Runs inside the hidden page and plays everyone with Jitsi's own library: each person sends a small
 * drawn picture with their initials and a soft tick now and then, and downloads nothing.
 */
async function crowd({ server, room, people }) {
  const load = (src) => new Promise((done, fail) => { const el = document.createElement('script'); Object.assign(el, { src, onload: done, onerror: () => fail(new Error(`${src} did not load`)) }); document.head.append(el); });
  await load(`https://${server}/config.js`);
  await load(`https://${server}/libs/lib-jitsi-meet.min.js`);
  const { config, JitsiMeetJS } = window;
  JitsiMeetJS.init({ disableAudioLevels: true });
  JitsiMeetJS.setLogLevel(JitsiMeetJS.logLevels.ERROR);
  const { connection: on, conference: at } = JitsiMeetJS.events;
  const sound = new AudioContext();
  window.crowd = {};

  const enter = (p, i) => new Promise((done, fail) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    const pen = canvas.getContext('2d');
    const draw = () => {
      pen.fillStyle = `hsl(${i * 33} 55% 32%)`;
      pen.fillRect(0, 0, 320, 180);
      pen.fillStyle = '#fff';
      pen.font = '600 56px system-ui';
      pen.textAlign = 'center';
      pen.fillText(p.initials, 160, 105);
      pen.beginPath();
      pen.arc(160 + 60 * Math.cos(Date.now() / 700 + i), 145, 7, 0, 7);
      pen.fill();
    };
    draw();
    const drawing = setInterval(draw, 100);
    const out = sound.createMediaStreamDestination();
    const ticking = setInterval(() => {
      const tone = sound.createOscillator();
      const soft = sound.createGain();
      soft.gain.value = 0.02;
      tone.frequency.value = 300 + i * 40;
      tone.connect(soft).connect(out);
      tone.start();
      tone.stop(sound.currentTime + 0.12);
    }, 9000 + i * 700);
    const link = new JitsiMeetJS.JitsiConnection(null, null, { ...config, serviceUrl: `${config.websocket || config.bosh}?room=${room.toLowerCase()}` });
    link.addEventListener(on.CONNECTION_FAILED, (...why) => fail(new Error(`${p.id}: ${why.join(' ')}`)));
    link.addEventListener(on.CONNECTION_ESTABLISHED, async () => {
      const call = link.initJitsiConference(room.toLowerCase(), { ...config, startAudioMuted: 99, startVideoMuted: 99, videoQuality: { codecPreferenceOrder: ['VP8'] } });
      call.on(at.CONFERENCE_FAILED, (...why) => fail(new Error(`${p.id}: ${why.join(' ')}`)));
      call.on(at.CONFERENCE_JOINED, () => done());
      call.setDisplayName(p.shown);
      call.setLastN(0);
      const video = canvas.captureStream(10);
      const tracks = await JitsiMeetJS.createLocalTracksFromMediaStreams([
        { stream: out.stream, track: out.stream.getAudioTracks()[0], mediaType: 'audio', sourceType: 'canvas' },
        { stream: video, track: video.getVideoTracks()[0], mediaType: 'video', sourceType: 'canvas', videoType: 'camera' },
      ]);
      await Promise.all(tracks.map((t) => call.addTrack(t)));
      window.crowd[p.id] = async () => {
        clearInterval(drawing);
        clearInterval(ticking);
        await call.leave();
        await link.disconnect();
      };
      call.join();
    });
    link.connect();
  });
  // One first, to open the call, and then three at a time
  await enter(people[0], 0);
  for (let i = 1; i < people.length; i += 3) await Promise.all(people.slice(i, i + 3).map((p, k) => enter(p, i + k)));
  return people.length;
}

/** Everyone in one hidden page. */
async function startPeople(people) {
  const exe = findBrowser();
  if (!exe) throw new Error('Edge or Chrome was not found. Start again with --alone and open every person yourself.');
  const call = await openCall(people);
  const profile = path.join(DATA, 'browser');
  const browser = run(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', '--mute-audio', '--window-size=400,300',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', 'about:blank',
  ]);
  const portFile = path.join(profile, 'DevToolsActivePort');
  let lines = [];
  for (let i = 0; i < 300 && lines.length < 2; i += 1) {
    await wait(100);
    if (fs.existsSync(portFile)) lines = fs.readFileSync(portFile, 'utf8').trim().split('\n').map((x) => x.trim());
  }
  if (lines.length < 2) throw new Error('The background browser did not start. Close Edge or Chrome windows you do not need and start the demo again.');
  const [port, address] = lines;
  const socket = new WebSocket(`ws://127.0.0.1:${port}${address}`);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('The background browser did not answer.')); });
  let last = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!waiting.has(m.id)) return;
    const [done, fail] = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) fail(new Error(m.error.message));
    else done(m.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => { last += 1; waiting.set(last, [done, fail]); socket.send(JSON.stringify({ id: last, method, params, sessionId })); });

  // Jitsi only talks to pages of its own address, so the hidden page is a plain text file of theirs
  const { targetId } = await send('Target.createTarget', { url: `https://${call.server}/config.js` });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
  // Until it has loaded there is only an empty page, where cameras and Jitsi do not work
  const loaded = `location.host === ${JSON.stringify(call.server)} && document.readyState === 'complete' && Boolean(navigator.mediaDevices)`;
  for (let i = 0; ; i += 1) {
    if ((await send('Runtime.evaluate', { expression: loaded, returnByValue: true }, sessionId).catch(() => null))?.result?.value) break;
    if (i > 300) throw new Error(`${call.server} did not open within 30 seconds. Check your internet connection and start the demo again.`);
    await wait(100);
  }
  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (out.exceptionDetails) throw new Error(`The people in the background could not join. ${out.exceptionDetails.exception?.description || out.exceptionDetails.text}`);
    return out.result.value;
  };
  // The panel first: whoever is first in a Jitsi call is its moderator
  const order = [...people.slice(1), people[0]].map((p) => ({ id: p.id, shown: shownName(p), initials: p.name.split(' ').map((w) => w[0]).join('') }));
  await evaluate(`(${crowd})(${JSON.stringify({ ...call, people: order })})`);
  return { send, evaluate, browser, call, takePlace: (id) => evaluate(`window.crowd?.[${JSON.stringify(id)}]?.().then(() => { delete window.crowd[${JSON.stringify(id)}]; })`) };
}

export async function startDemo({ alone = false } = {}) {
  // Checked before anything is touched, so a second start cannot disturb a demo that is in use
  if (await fetch(`http://localhost:${PORT}/healthz`).then(() => true, () => false)) {
    throw new Error('The demo is already running in another terminal. Use that one, or press Ctrl+C there first.');
  }
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html')) || !process.argv.includes('--no-build')) {
    console.log('Building the website...');
    const built = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
    if (built.status !== 0) throw new Error('The website could not be built.');
  }
  fs.rmSync(DATA, { recursive: true, force: true });
  fs.mkdirSync(path.join(DATA, '.data'), { recursive: true });
  fs.writeFileSync(path.join(DATA, '.data', 'store.json'), JSON.stringify(demoData()));
  let people = [];
  let background = null;
  await startSite((email, code) => {
    console.log(`\nLogin code for ${email}:  ${code}`);
    const person = people.find((p) => p.email === email);
    if (person) background?.takePlace(person.id).catch(() => {});
  });
  people = await personalLinks();
  startPage(people, async (id) => background?.takePlace(id));
  // Fewer people in the background for a slow computer: --people=5
  if (!alone) {
    const crew = people.slice(0, Number(option('people', people.length)));
    console.log(`Bringing ${crew.length} made-up people into the call. This takes about half a minute...`);
    background = await startPeople(crew);
  }
  return { people, background, page: `http://localhost:${PAGE_PORT}`, site: `http://localhost:${PORT}`, password: PASSWORD, stop, children };
}

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const demo = await startDemo({ alone: process.argv.includes('--alone') });
    console.log(`\nThe interview demo is running. Open this page:\n\n   ${demo.page}\n\nPress Ctrl+C here to stop it.`);
  } catch (err) {
    console.error(`\n${err.message}`);
    stop(1);
  }
}
