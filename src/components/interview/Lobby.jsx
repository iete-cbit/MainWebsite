import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Mic, MicOff, Video, VideoOff } from 'lucide-react';

const KEY = 'cbit_iete_interview_devices';

/** Camera and microphone on or off, as this person last chose. */
export function savedChoice() {
  try {
    const { cam = true, mic = true } = JSON.parse(localStorage.getItem(KEY)) || {};
    return { cam, mic };
  } catch {
    return { cam: true, mic: true };
  }
}

function keepChoice(choice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(choice));
  } catch {
    // private mode: the choice is just not remembered
  }
}

function deviceProblem(err, what) {
  if (err?.name === 'NotAllowedError') return `Your browser is blocking the ${what}. Allow it with the icon beside the web address, then try again.`;
  if (err?.name === 'NotFoundError') return `No ${what} was found on this device.`;
  if (err?.name === 'NotReadableError') return `Another app is using your ${what}. Close it, then try again.`;
  return `The ${what} could not be started. Please try again.`;
}

/** Starts a camera or microphone for the check before joining, and stops it afterwards. */
function useTrial(on, what, wanted) {
  const [stream, setStream] = useState(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    setProblem('');
    if (!on) return undefined;
    let current = true;
    let mine = null;
    const stop = () => mine?.getTracks().forEach((t) => t.stop());
    (async () => {
      try {
        mine = await navigator.mediaDevices.getUserMedia(wanted);
        if (current) setStream(mine);
        else stop();
      } catch (err) {
        if (current) setProblem(deviceProblem(err, what));
      }
    })();
    return () => {
      current = false;
      stop();
      setStream(null);
    };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return [stream, problem];
}

/** Check your camera and microphone before going in. */
export default function Lobby({ title, text, joining, problem, onJoin, onBack, joinLabel = 'Join interview', backLabel = 'All interviews', disabled = false, children }) {
  const [choice, setChoice] = useState(savedChoice);
  const video = useRef(null);
  const bar = useRef(null);
  const [cam, camProblem] = useTrial(choice.cam, 'camera', { video: { width: 640, height: 360 } });
  const [mic, micProblem] = useTrial(choice.mic, 'microphone', { audio: true });
  const set = (change) => {
    const next = { ...choice, ...change };
    setChoice(next);
    keepChoice(next);
  };

  useEffect(() => {
    if (video.current) video.current.srcObject = cam;
  }, [cam]);

  useEffect(() => {
    if (!mic) return undefined;
    const sound = new window.AudioContext();
    const meter = sound.createAnalyser();
    meter.fftSize = 512;
    sound.createMediaStreamSource(mic).connect(meter);
    const samples = new Uint8Array(meter.fftSize);
    const timer = setInterval(() => {
      meter.getByteTimeDomainData(samples);
      const loudest = samples.reduce((most, s) => Math.max(most, Math.abs(s - 128)), 0) / 128;
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, loudest * 1.6)})`;
    }, 100);
    return () => {
      clearInterval(timer);
      sound.close();
    };
  }, [mic]);

  return (
    <div className="ivr-lobby">
      <div className="ivr-lobby-card">
        {onBack && <button type="button" className="ivr-back" onClick={onBack}><ArrowLeft aria-hidden="true" /> {backLabel}</button>}
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
        <div className="ivr-preview">
          {choice.cam && !camProblem ? <video ref={video} muted playsInline autoPlay /> : <span>{camProblem || 'Your camera is off'}</span>}
          <div className="ivr-preview-buttons">
            <button type="button" className={`ivr-round${choice.mic ? '' : ' is-off'}`} onClick={() => set({ mic: !choice.mic })} aria-pressed={choice.mic} aria-label={choice.mic ? 'Turn microphone off' : 'Turn microphone on'}>
              {choice.mic ? <Mic aria-hidden="true" /> : <MicOff aria-hidden="true" />}
            </button>
            <button type="button" className={`ivr-round${choice.cam ? '' : ' is-off'}`} onClick={() => set({ cam: !choice.cam })} aria-pressed={choice.cam} aria-label={choice.cam ? 'Turn camera off' : 'Turn camera on'}>
              {choice.cam ? <Video aria-hidden="true" /> : <VideoOff aria-hidden="true" />}
            </button>
          </div>
        </div>
        {choice.mic && !micProblem && (
          <div className="ivr-level">
            <span>Say something to test your microphone</span>
            <i><b ref={bar} /></i>
          </div>
        )}
        {micProblem && <p className="ivr-problem" role="alert">{micProblem}</p>}
        {problem && <p className="ivr-problem" role="alert">{problem}</p>}
        <button type="button" className="ivr-btn is-main is-wide" disabled={joining || disabled} onClick={() => onJoin(choice)}>
          {joining ? <><Loader2 className="animate-spin" aria-hidden="true" /> Joining...</> : joinLabel}
        </button>
      </div>
    </div>
  );
}
