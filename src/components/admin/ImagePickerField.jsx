import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { compressImageToDataUrl } from './MultiImagePickerField';
import { FileButton } from './AdminUI';

const PRESET_IMAGES = [
  { label: 'ECE Lab', url: '/images/hero-electronics-lab.jpg' },
  { label: 'PCB Workshop', url: '/images/pcb-hardware-workshop.jpg' },
  { label: 'VLSI Wafer', url: '/images/vlsi-semiconductor-clean.jpg' },
  { label: 'Seminar Hall', url: '/images/campus-auditorium-seminar.jpg' },
  { label: 'IoT Showcase', url: '/images/iot-robotics-showcase.jpg' },
  { label: 'Black Hoodie', url: '/images/merch-hoodie-black.jpg' },
  { label: 'Cobalt Tee', url: '/images/merch-tshirt-royal.jpg' },
  { label: 'Varsity Jacket', url: '/images/merch-varsity-jacket.jpg' },
  { label: 'Maker Bundle', url: '/images/merch-tech-bundle.jpg' },
];

export default function ImagePickerField({ label = 'Image', value, onChange }) {
  const [uploadNote, setUploadNote] = useState('');

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadNote(`Preparing ${file.name}...`);
    const dataUrl = await compressImageToDataUrl(file);
    if (dataUrl) {
      onChange(dataUrl);
      setUploadNote(`Added ${file.name}. It uploads when you publish.`);
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-2">
      <span className="adm-label">{label}</span>
      <div className="adm-picker-row">
        <input
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Photo link (https://... or /images/...)"
          aria-label={`${label} link`}
          className="adm-input"
        />
        <FileButton icon={Upload} accept="image/*" onChange={handleFile}>Upload photo</FileButton>
      </div>
      <div className="adm-chips">
        {PRESET_IMAGES.map((preset) => (
          <button
            type="button"
            key={preset.url}
            onClick={() => {
              onChange(preset.url);
              setUploadNote('');
            }}
            className={`adm-chip ${value === preset.url ? 'is-active' : ''}`}
          >
            {preset.label}
          </button>
        ))}
      </div>
      {uploadNote && <p className="adm-muted">{uploadNote}</p>}
    </div>
  );
}
