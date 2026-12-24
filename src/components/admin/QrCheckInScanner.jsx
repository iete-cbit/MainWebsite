import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  ScanLine,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '../../utils/api';
import { Button } from './AdminUI';

function playTone(kind) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = kind === 'ok' ? 880 : kind === 'warn' ? 520 : 260;
    gain.gain.value = 0.08;
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // ignore audio restrictions
  }
}

async function createNativeQrDetector() {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  try {
    if (typeof window.BarcodeDetector.getSupportedFormats === 'function') {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (!formats.includes('qr_code')) return null;
    }
    return new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

function decodeCanvasWithJsQr(canvas, ctx, source, maxSide) {
  const srcW = source.videoWidth || source.naturalWidth || source.width || 0;
  const srcH = source.videoHeight || source.naturalHeight || source.height || 0;
  if (!srcW || !srcH) return '';
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  ctx.drawImage(source, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const found = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
  return found?.data || '';
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not open image file.'));
    };
    img.src = url;
  });
}

/**
 * Cross-browser in-browser QR Check-In Scanner for event & fest coordinators.
 * - Uses native BarcodeDetector when available + jsQR fallback (works on iOS Safari,
 *   Android Chrome, Firefox, Edge, and desktop browsers).
 * - Photo upload / phone camera capture decoding (works even over plain HTTP).
 * - Manual Pass ID / USB QR barcode scanner input.
 */
export default function QrCheckInScanner({ expectedEventId = '', eventLabel = '', onCheckedIn, onClose }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScanRef = useRef({ value: '', at: 0 });
  const lastFrameRef = useRef(0);
  const busyRef = useRef(false);
  const detectorRef = useRef(null);
  const detectorCheckedRef = useRef(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const [decodingPhoto, setDecodingPhoto] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [lastResult, setLastResult] = useState(null); // { tone: 'ok'|'warn'|'bad', message, ... }
  const [history, setHistory] = useState([]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const getDetector = useCallback(async () => {
    if (!detectorCheckedRef.current) {
      detectorCheckedRef.current = true;
      detectorRef.current = await createNativeQrDetector();
    }
    return detectorRef.current;
  }, []);

  const submitPayload = useCallback(
    async (rawPayload) => {
      const value = String(rawPayload || '').trim();
      if (!value || busyRef.current) return;
      const now = Date.now();
      if (lastScanRef.current.value === value && now - lastScanRef.current.at < 2600) return;
      lastScanRef.current = { value, at: now };

      busyRef.current = true;
      setChecking(true);
      try {
        const res = await api('/api/admin?action=checkin-qr', {
          method: 'POST',
          body: { payload: value, expectedEventId: expectedEventId || '' },
        });
        const tone = res.alreadyCheckedIn ? 'warn' : 'ok';
        playTone(tone);
        const entry = {
          id: `${Date.now()}-${Math.random()}`,
          tone,
          message: res.message,
          name: res.record?.leader?.name || res.record?.teamName || res.record?.id,
          rollNo: res.record?.leader?.rollNo || res.record?.customer?.rollNo || '',
          passId: res.record?.id || '',
          eventName: res.record?.eventName || '',
          at: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        };
        setLastResult(entry);
        setHistory((prev) => [entry, ...prev].slice(0, 8));
        if (res.record) onCheckedIn?.(res.record);
        setManualCode('');
      } catch (err) {
        playTone('bad');
        const entry = {
          id: `${Date.now()}-${Math.random()}`,
          tone: 'bad',
          message: err.message || 'Invalid QR pass.',
          passId: value.slice(0, 36),
          at: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        };
        setLastResult(entry);
        setHistory((prev) => [entry, ...prev].slice(0, 8));
      } finally {
        busyRef.current = false;
        setChecking(false);
      }
    },
    [expectedEventId, onCheckedIn]
  );

  // Attach the live stream & run the scan loop ONLY AFTER <video> mounts (when cameraOn === true).
  useEffect(() => {
    if (!cameraOn || !streamRef.current) return;
    let cancelled = false;
    const video = videoRef.current;
    if (!video) return;

    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.muted = true;
    video.srcObject = streamRef.current;

    const startLoop = async () => {
      try {
        await video.play();
      } catch {
        // Mobile autoplay may still proceed once metadata loads
      }
      const detector = await getDetector();
      if (!canvasRef.current) canvasRef.current = document.createElement('canvas');
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const scanFrame = async (ts) => {
        if (cancelled || !streamRef.current || !videoRef.current) return;
        const vid = videoRef.current;
        if (vid.readyState >= 2 && vid.videoWidth > 0 && ts - lastFrameRef.current >= 140) {
          lastFrameRef.current = ts;
          let decoded = '';
          if (detector) {
            try {
              const codes = await detector.detect(vid);
              decoded = codes?.[0]?.rawValue || '';
            } catch {
              detectorRef.current = null;
            }
          }
          if (!decoded && ctx) {
            try {
              decoded = decodeCanvasWithJsQr(canvas, ctx, vid, 640);
            } catch {
              // ignore transient frame error
            }
          }
          if (decoded && !cancelled) {
            await submitPayload(decoded);
          }
        }
        if (!cancelled) {
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    };

    startLoop();

    return () => {
      cancelled = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraOn, getDetector, submitPayload]);

  const startCamera = async (nextFacing = facingMode) => {
    setCameraError('');
    if (
      typeof window !== 'undefined' &&
      !window.isSecureContext &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      setCameraError(
        'Mobile browsers block live camera access on http:// links. Open the live https:// website to use live camera scan, or tap “Scan QR photo” below.'
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser. Tap “Scan QR photo” or enter the Pass ID below.');
      return;
    }

    stopCamera();
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch (firstErr) {
      // Fallback for laptops/devices rejecting facingMode or resolution constraints
      if (firstErr?.name === 'OverconstrainedError' || firstErr?.name === 'NotFoundError') {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch (fallbackErr) {
          setCameraError(
            fallbackErr?.name === 'NotAllowedError'
              ? 'Camera permission denied. Allow camera access in your browser settings, or use “Scan QR photo”.'
              : 'Could not open camera on this device. Use “Scan QR photo” or enter the Pass ID below.'
          );
          return;
        }
      } else {
        setCameraError(
          firstErr?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in your browser settings, or use “Scan QR photo”.'
            : firstErr?.name === 'NotReadableError'
              ? 'Camera is busy in another app. Close other camera apps and try again.'
              : 'Could not open camera. Use “Scan QR photo” or enter the Pass ID below.'
        );
        return;
      }
    }

    streamRef.current = stream;
    setFacingMode(nextFacing);
    setCameraOn(true);
  };

  const flipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    startCamera(next);
  };

  const handlePhotoScan = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCameraError('');
    setDecodingPhoto(true);
    try {
      let source = null;
      let shouldClose = false;
      if (typeof createImageBitmap === 'function') {
        try {
          source = await createImageBitmap(file);
          shouldClose = true;
        } catch {
          source = await loadImageElement(file);
        }
      } else {
        source = await loadImageElement(file);
      }

      let decoded = '';
      const detector = await getDetector();
      if (detector) {
        try {
          const codes = await detector.detect(source);
          decoded = codes?.[0]?.rawValue || '';
        } catch {
          decoded = '';
        }
      }

      if (!decoded) {
        if (!canvasRef.current) canvasRef.current = document.createElement('canvas');
        const ctx = canvasRef.current.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          decoded = decodeCanvasWithJsQr(canvasRef.current, ctx, source, 1024);
          if (!decoded) {
            decoded = decodeCanvasWithJsQr(canvasRef.current, ctx, source, 1600);
          }
        }
      }

      if (shouldClose) source.close?.();

      if (decoded) {
        await submitPayload(decoded);
      } else {
        playTone('bad');
        setLastResult({
          tone: 'bad',
          message: 'No QR code found in that image. Hold the camera steadier closer to the QR, or enter the Pass ID below.',
        });
      }
    } catch {
      playTone('bad');
      setLastResult({ tone: 'bad', message: 'Could not read QR code from that image.' });
    } finally {
      setDecodingPhoto(false);
    }
  };

  return (
    <div className="adm-card adm-qr-card">
      <div className="adm-card-head">
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
          <ScanLine size={18} aria-hidden="true" />
          QR Check-In Scanner{eventLabel ? ` · ${eventLabel}` : ''}
        </h3>
        {onClose && (
          <Button
            size="icon"
            icon={X}
            aria-label="Close scanner"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          />
        )}
      </div>

      <div className="adm-qr-controls">
        {cameraOn ? (
          <>
            <Button variant="danger" icon={CameraOff} onClick={stopCamera}>Stop camera</Button>
            <Button icon={RefreshCw} onClick={flipCamera}>Flip camera</Button>
          </>
        ) : (
          <Button variant="primary" icon={Camera} onClick={() => startCamera()}>Start camera scan</Button>
        )}
        <label className="adm-btn adm-btn--secondary">
          <Upload aria-hidden="true" />
          {decodingPhoto ? 'Reading QR…' : 'Scan QR photo'}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={decodingPhoto}
            onChange={handlePhotoScan}
            className="adm-file"
          />
        </label>
      </div>

      {cameraError && <p className="adm-warn">{cameraError}</p>}

      {cameraOn && (
        <div className="adm-qr-video-wrap">
          <video ref={videoRef} autoPlay playsInline muted className="adm-qr-video" />
          <div className="adm-qr-frame" aria-hidden="true" />
        </div>
      )}

      <form
        className="adm-qr-manual"
        onSubmit={(e) => {
          e.preventDefault();
          submitPayload(manualCode);
        }}
      >
        <input
          className="adm-input"
          placeholder="Or type / USB-scan Pass ID (e.g. EVT-… or CBIT-IETE:FEST:…)"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={checking || !manualCode.trim()}>
          {checking ? 'Checking…' : 'Check in'}
        </Button>
      </form>

      {lastResult && (
        <div className={`adm-qr-result is-${lastResult.tone}`} role="status">
          {lastResult.tone === 'ok' && <CheckCircle2 size={20} />}
          {lastResult.tone === 'warn' && <AlertTriangle size={20} />}
          {lastResult.tone === 'bad' && <XCircle size={20} />}
          <div>
            <strong>{lastResult.message}</strong>
            {(lastResult.rollNo || lastResult.passId) && (
              <div className="adm-muted">
                {[lastResult.rollNo, lastResult.passId, lastResult.eventName].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="adm-qr-history">
          <div className="adm-label">Recent scans</div>
          {history.map((h) => (
            <div key={h.id} className="adm-qr-hist-row">
              <span className={`adm-qr-dot is-${h.tone}`} aria-hidden="true" />
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{h.name || h.passId}</strong> — {h.message}
              </span>
              <span className="adm-muted">{h.at}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
