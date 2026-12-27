import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The video call itself: a Jitsi Meet window shown inside our page. The call runs on a public Jitsi
 * server (kMeet unless the admin picks another), so nobody needs an account and this website carries
 * no video. We only load the window, never the server's script, so its code cannot touch our page.
 *
 * Jitsi reports what happens in the call by messages to the page around it. Those messages are
 * wrapped as { postis: true, scope, method, params }; both sides first say "__ready__" to each other.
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
  // Public servers may make everyone a moderator: candidates and guests get no buttons to mute or remove others
  if (role === 'candidate' || role === 'guest') {
    Object.assign(settings, {
      'config.disableRemoteMute': true,
      'config.remoteVideoMenu': { disabled: true, disableKick: true, disableGrantModerator: true, disablePrivateChat: true },
      'config.toolbarButtons': BUTTONS.filter((b) => b !== 'participants-pane'),
    });
  }
  const hash = Object.entries(settings).map(([k, v]) => `${k}=${encodeURIComponent(JSON.stringify(v))}`).join('&');
  return `https://${server}/${encodeURIComponent(room)}#jitsi_meet_external_api_id=0&${hash}`;
}

/** phase: 'joining' | 'in' | 'slow' (still not in after a while) | 'over' */
export function useCallWindow(server) {
  const frame = useRef(null);
  const others = useRef(new Set());
  const [phase, setPhase] = useState('joining');
  const [count, setCount] = useState(1);

  const send = useCallback(
    (method, params) => frame.current?.contentWindow?.postMessage(JSON.stringify({ postis: true, scope: SCOPE, method, params }), `https://${server}`),
    [server]
  );

  useEffect(() => {
    const hello = String(Math.random());
    const answered = new Set();
    const greet = setInterval(() => send('__ready__', hello), 500);
    const slow = setTimeout(() => setPhase((p) => (p === 'joining' ? 'slow' : p)), 40000);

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
        setPhase('in');
        // Everyone in equal tiles, instead of one big picture
        send('message', { type: 'event', data: { name: 'set-tile-view', data: [true] } });
      } else if (event.name === 'participant-joined' || event.name === 'participant-left') {
        if (event.name === 'participant-joined') others.current.add(event.id);
        else others.current.delete(event.id);
        setCount(1 + others.current.size);
      } else if (event.name === 'video-conference-left') {
        others.current.clear();
        setCount(1);
      } else if (event.name === 'video-ready-to-close') setPhase('over');
    };
    window.addEventListener('message', heard);
    return () => {
      clearInterval(greet);
      clearTimeout(slow);
      window.removeEventListener('message', heard);
    };
  }, [server, send]);

  /** Hangs up before the window goes, or the others would still see this person for a while. */
  const hangUp = useCallback(() => {
    send('message', { type: 'event', data: { name: 'video-hangup', data: [] } });
    setTimeout(() => setPhase('over'), 1500);
  }, [send]);

  return { frame, phase, count, hangUp };
}
