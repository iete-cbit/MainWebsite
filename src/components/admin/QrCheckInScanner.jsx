import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  ScanLine,
  X,
} from 'lucide-react';
import { api } from '../../utils/api';
import { Button } from './AdminUI';

function playTone(kind) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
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

/**
 * Zero-dependency in-browser QR Check-In Scanner for event & fest coordinators.
 * - Primary: live camera feed using native BarcodeDetector (Chrome, Edge, Android Chrome)
 * - Photo upload / snap QR image
 * - Manual Pass ID / USB QR barcode scanner input (works on every browser/device)
 */
export default function QrCheckInScanner({ expectedEventId = '', eventLabel = '', onCheckedIn, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScanRef = useRef({ value: '', at: 0 });
  const busyRef = useRef(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [lastResult, setLastResult] = useState(null); // { tone: 'ok'|'warn'|'bad', message, record }
  const [history, setHistory] = useState([]);

  const hasDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window;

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

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser. Use a USB scanner or type the Pass ID below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);

      if (!hasDetector) {
        setCameraError(
          'Live QR auto-detection is not built into this browser (e.g. older Safari). Use Chrome/Edge/Android Chrome, or scan with a USB reader / type the Pass ID below.'
        );
        return;
      }

      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const scanLoop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const codes = await detector.detect(videoRef.current);
            if (codes?.[0]?.rawValue) {
              await submitPayload(codes[0].rawValue);
            }
          }
        } catch {
          // ignore transient frame read errors
        }
        rafRef.current = requestAnimationFrame(scanLoop);
      };
      rafRef.current = requestAnimationFrame(scanLoop);
    } catch (err) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or enter the Pass ID below.'
          : 'Could not open camera. Enter the Pass ID or use a USB scanner below.'
      );
      stopCamera();
    }
  };

  const handlePhotoScan = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!hasDetector) {
      setCameraError('QR photo decoding requires Chrome, Edge, or Android Chrome. Enter the Pass ID manually below.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      bitmap.close?.();
      if (codes?.[0]?.rawValue) {
        await submitPayload(codes[0].rawValue);
      } else {
        setLastResult({
          tone: 'bad',
          message: 'No QR code found in that image. Try a clearer photo or enter the Pass ID below.',
        });
      }
    } catch {
      setLastResult({ tone: 'bad', message: 'Could not read QR code from that image.' });
    }
  };

  return (
    <div className="adm-card adm-qr-card">
      <div className="adm-card-head">
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
          <ScanLine size={18} aria-hidden="true" />
          QR Check-In Scanner{eventLabel ? ` · ${eventLabel}` : ''}
        </h3>
        {onClose && <Button size="icon" icon={X} aria-label="Close scanner" onClick={() => { stopCamera(); onClose(); }} />}
      </div>

      <div className="adm-qr-controls">
        {cameraOn ? (
          <Button variant="danger" icon={CameraOff} onClick={stopCamera}>Stop camera</Button>
        ) : (
          <Button variant="primary" icon={Camera} onClick={startCamera}>Start camera scan</Button>
        )}
        <label className="adm-btn adm-btn--secondary">
          <Upload aria-hidden="true" />
          Scan QR photo
          <input type="file" accept="image/*" capture="environment" onChange={handlePhotoScan} className="adm-file" />
        </label>
      </div>

      {cameraError && <p className="adm-warn">{cameraError}</p>}

      {cameraOn && (
        <div className="adm-qr-video-wrap">
          <video ref={videoRef} playsInline muted className="adm-qr-video" />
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
