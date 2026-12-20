import React, { useState } from 'react';
import { Upload, Plus, X, ArrowUp } from 'lucide-react';
import { Button, FileButton } from './AdminUI';

const PRESET_IMAGES = [
  { label: 'ECE Lab', url: '/images/hero-electronics-lab.jpg' },
  { label: 'PCB Lab', url: '/images/pcb-hardware-workshop.jpg' },
  { label: 'VLSI Wafer', url: '/images/vlsi-semiconductor-clean.jpg' },
  { label: 'Seminar', url: '/images/campus-auditorium-seminar.jpg' },
  { label: 'IoT Expo', url: '/images/iot-robotics-showcase.jpg' },
  { label: 'Black Hoodie', url: '/images/merch-hoodie-black.jpg' },
  { label: 'Cobalt Tee', url: '/images/merch-tshirt-royal.jpg' },
  { label: 'Varsity', url: '/images/merch-varsity-jacket.jpg' },
  { label: 'Bundle', url: '/images/merch-tech-bundle.jpg' },
];

export function compressImageToDataUrl(file, maxWidth = 1280) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export default function MultiImagePickerField({
  label = 'Photos (Multiple supported)',
  images = [],
  onChange,
}) {
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);

  const safeImages = Array.isArray(images) ? images : [];

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setBusy(true);
    const dataUrls = await Promise.all(files.map((f) => compressImageToDataUrl(f)));
    onChange([...safeImages, ...dataUrls.filter(Boolean)]);
    setBusy(false);
    e.target.value = '';
  };

  const addUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onChange([...safeImages, trimmed]);
    setUrlInput('');
  };

  const removeAt = (idx) => {
    onChange(safeImages.filter((_, i) => i !== idx));
  };

  const makePrimary = (idx) => {
    if (idx === 0) return;
    const copy = [...safeImages];
    const [picked] = copy.splice(idx, 1);
    onChange([picked, ...copy]);
  };

  return (
    <div className="space-y-2">
      <span className="adm-label">{label} ({safeImages.length})</span>
      <div className="adm-picker-row has-two">
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addUrl();
            }
          }}
          placeholder="Photo link (https://... or /images/...)"
          aria-label={`${label} link`}
          className="adm-input"
        />
        <Button icon={Plus} onClick={addUrl}>Add link</Button>
        <FileButton icon={Upload} multiple accept="image/*" onChange={handleFiles}>
          {busy ? 'Processing...' : 'Upload photos'}
        </FileButton>
      </div>
      <div className="adm-chips">
        {PRESET_IMAGES.map((preset) => (
          <button
            type="button"
            key={preset.url}
            onClick={() => onChange([...safeImages, preset.url])}
            className="adm-chip"
          >
            + {preset.label}
          </button>
        ))}
      </div>

      {/* Selected Gallery Grid */}
      {safeImages.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-1">
          {safeImages.map((src, idx) => (
            <div
              key={`${src.slice(0, 24)}-${idx}`}
              className="group relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-white"
            >
              <img src={src} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
              {idx === 0 && (
                <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-iete-600 text-white text-[9px] font-bold">
                  COVER
                </span>
              )}
              <button
                type="button"
                onClick={() => removeAt(idx)}
                title="Remove photo"
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
              {idx > 0 && (
                <button
                  type="button"
                  onClick={() => makePrimary(idx)}
                  title="Make Cover Photo"
                  className="absolute bottom-1 left-1 right-1 py-0.5 rounded bg-black/70 hover:bg-iete-600 text-white text-[9px] font-semibold flex items-center justify-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <ArrowUp className="w-2.5 h-2.5" /> Cover
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
