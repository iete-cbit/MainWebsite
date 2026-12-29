import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The video call itself: a Jitsi Meet window shown inside our page. The call runs on a public Jitsi
 * server (kMeet unless the admin picks another), so nobody needs an account and this website carries
 * no video. We only load the window, never the server's script, so its code cannot touch our page.
 *
 * Jitsi reports what happens in the call by messages to the page around it. Those messages are
 * wrapped as { postis: true, scope, method, params }; both sides first say "__ready__" to each other.
 *
 * The interview room is locked with a password (`lock`), which changes after every candidate. Our page
 * types it in when the call asks for it, so nobody ever sees or needs it. That also happens later on: when
 * a phone loses its connection for a while, the call starts again by itself and asks once more.
 */
const SCOPE = 'jitsi_meet_external_api_0';
const BUTTONS = [
  'microphone', 'camera', 'desktop', 'chat', 'raisehand', 'participants-pane', 'tileview', 'select-background', 'settings', 'hangup',
];

/** Small pictures in the lightest format: enough for eleven tiles, and kind to older laptops and phones. */
const pictures = (height, fps) => ({
  'config.resolution': height,
  'config.constraints': { video: { height: { ideal: height, max: height, min: 180 }, width: { ideal: (height * 16) / 9, max: (height * 16) / 9, min: 320 }, frameRate: { max: fps, min: 5 } } },
  'config.videoQuality.codecPreferenceOrder': ['VP8', 'H264', 'VP9'],
  'config.videoQuality.mobileCodecPreferenceOrder': ['VP8', 'H264', 'VP9'],
});

/** Everyone's post is part of their name in the call. Jitsi would show "&" as "&amp;". */
export const shownName = ({ name, title, role }) => `${name} (${role === 'candidate' ? 'Candidate' : title})`.replaceAll('&', 'and');

export function callAddress({ server, room }, { name, title, role }, choice) {
  const settings = {
    // The camera check was on our own page; older servers know only the first name
    'config.prejoinPageEnabled': false,
    'config.prejoinConfig.enabled': false,
    'config.startWithAudioMuted': !choice.mic,
    'config.startWithVideoMuted': !choice.cam,
    // Phones would otherwise be sent to an app store page first
    'config.disableDeepLinking': true,
    'config.deeplinking.disabled': true,
    'config.disableInviteFunctions': true,
    'config.defaultLanguage': 'en',
    'config.toolbarButtons': BUTTONS,
    // Nobody is muted for coming late, and everyone's picture is shown
    'config.startAudioMuted': 99,
    'config.startVideoMuted': 99,
    'config.channelLastN': -1,
    ...pictures(role === 'candidate' ? 540 : 360, 24),
    'userInfo.displayName': shownName({ name, title, role }),
  };
  // Everyone stays in the one interview room. A guest of a meeting is a 'guest', one of the interviews a 'visitor'.
  if (role !== 'guest' && role !== 'member') Object.assign(settings, { 'config.hideAddRoomButton': true, 'config.breakoutRooms': { hideAddRoomButton: true } });
  // Public servers may make everyone a moderator: candidates and guests get no buttons to mute or remove others
  if (['candidate', 'guest', 'visitor'].includes(role)) {
    Object.assign(settings, {
      'config.disableRemoteMute': true,
      'config.remoteVideoMenu': { disabled: true, disableKick: true, disableGrantModerator: true, disablePrivateChat: true },
      'config.toolbarButtons': BUTTONS.filter((b) => b !== 'participants-pane'),
    });
  }
  const hash = Object.entries(settings).map(([k, v]) => `${k}=${encodeURIComponent(JSON.stringify(v))}`).join('&');
  return `https://${server}/${encodeURIComponent(room)}#jitsi_meet_external_api_id=0&${hash}`;
}

/**
 * phase: 'joining' (also when the call starts again) | 'in' | 'slow' (still not in after a while) | 'over'
 * lock:  { key, keeper, out, onRefused }. The password; whether this person sets it (the panel does,
 *        candidates and guests do not); who must leave the call, by their id there; and what to do when the
 *        call does not take the password.
 */
export function useCallWindow(server, lock) {
  const frame = useRef(null);
  const others = useRef(new Map());
  const rules = useRef(lock);
  rules.current = lock;
  // The newest password first, then those before it: the call may still have one of them
  const keys = useRef([]);
  const tries = useRef(0);
  if (lock?.key && keys.current[0] !== lock.key) {
    keys.current = [lock.key, ...keys.current].slice(0, 4);
    tries.current = 0;
  }
  const [phase, setPhase] = useState('joining');
  const [me, setMe] = useState('');
  const [people, setPeople] = useState([]); // the others: { id, name, since }
  const [locked, setLocked] = useState(false); // the call asked for the password

  const send = useCallback(
    (method, params) => frame.current?.contentWindow?.postMessage(JSON.stringify({ postis: true, scope: SCOPE, method, params }), `https://${server}`),
    [server]
  );

  const command = useCallback((name, ...data) => send('message', { type: 'event', data: { name, data } }), [send]);

  useEffect(() => {
    let refused = 0;
    let trying = 0;
    const show = () => setPeople([...others.current.values()]);
    const hello = String(Math.random());
    const answered = new Set();
    const greet = setInterval(() => send('__ready__', hello), 500);

    const heard = (e) => {
      if (e.origin !== `https://${server}` || e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      let message;
      try {
        message = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!message?.postis || message.scope !== SCOPE) return;
      if (message.method === '__ready__') {
        if (message.params === hello) clearInterval(greet);
        else if (!answered.has(message.params)) {
          answered.add(message.params);
          send('__ready__', message.params);
        }
        return;
      }
      const event = message.params?.data;
      if (message.method !== 'message' || !event?.name) return;
      if (event.name === 'video-conference-joined') {
        // The others were already announced, just before this
        clearTimeout(trying);
        refused = 0;
        tries.current = 0;
        setLocked(false);
        setMe(String(event.id || ''));
        setPhase('in');
        // Everyone in equal tiles, instead of one big picture
        command('set-tile-view', true);
      } else if (event.name === 'password-required' && rules.current) {
        // Again when it was wrong: it may have changed a moment ago
        clearTimeout(trying);
        trying = setTimeout(() => {
          command('password', keys.current[tries.current % keys.current.length]);
          tries.current += 1;
        }, tries.current ? 1500 : 0);
        refused += 1;
        if (refused % 4 === 3) rules.current.onRefused?.();
        setLocked(true);
        setPhase((p) => (p === 'in' ? 'joining' : p));
      } else if (event.name === 'participant-joined') {
        others.current.set(event.id, { id: event.id, name: event.displayName || '', since: Date.now() });
        show();
      } else if (event.name === 'participant-left' || event.name === 'participant-kicked-out') {
        others.current.delete(event.name === 'participant-left' ? event.id : event.kicked?.id);
        show();
      } else if (event.name === 'display-name-change' && others.current.has(event.id)) {
        others.current.set(event.id, { ...others.current.get(event.id), name: event.displayname || event.displayName || '' });
        show();
      } else if (event.name === 'video-conference-left') {
        others.current.clear();
        show();
        // Not for good, or the window closes a moment later
        setPhase((p) => (p === 'in' ? 'joining' : p));
      } else if (event.name === 'video-ready-to-close') setPhase('over');
    };
    window.addEventListener('message', heard);
    return () => {
      clearInterval(greet);
      clearTimeout(trying);
      window.removeEventListener('message', heard);
    };
  }, [server, send, command]);

  useEffect(() => {
    if (phase !== 'joining') return undefined;
    const timer = setTimeout(() => setPhase((p) => (p === 'joining' ? 'slow' : p)), 40000);
    return () => clearTimeout(timer);
  }, [phase]);

  // The panel keeps the room locked, also after their call started again (`me` is new then). Several of them
  // setting the same password does no harm.
  const { key, keeper, out } = lock || {};
  useEffect(() => {
    if (phase === 'in' && keeper && key) command('password', key);
  }, [phase, me, keeper, key, command]);

  // Whoever had to leave does so by themself. If not, the call removes them after a few seconds.
  const leaving = keeper ? people.filter((p) => out?.includes(p.id)).map((p) => p.id).join() : '';
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = setInterval(() => leaving.split(',').forEach((id) => command('kick-participant', id)), 4000);
    return () => clearInterval(timer);
  }, [leaving, command]);

  /** Hangs up before the window goes, or the others would still see this person for a while. */
  const hangUp = useCallback(() => {
    command('video-hangup');
    setTimeout(() => setPhase('over'), 1500);
  }, [command]);

  const remove = useCallback((id) => command('kick-participant', id), [command]);

  return { frame, phase, me, people, count: 1 + people.length, locked, hangUp, remove };
}
