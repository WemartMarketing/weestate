import { useEffect, useState } from 'react';
import { STATUS_TONE } from '../lib/format.js';

const PALETTES = [
  ['#0f3d3a', '#1f7a6f'],
  ['#1e2a44', '#3f5a8a'],
  ['#3b2f2a', '#8a6a4f'],
  ['#23303b', '#5b7387'],
  ['#2d2a3e', '#6a5f8f'],
  ['#1f3326', '#4f7d5c'],
];

function hash(s) {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

function initials(name) {
  return String(name || '')
    .replace(/[-–].*$/, '')
    .split(/\s+/)
    .filter((w) => w.length > 2 || /^\d/.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/** Foto do empreendimento; sem foto, mostra uma arte neutra (não é imagem do imóvel). */
export function Photo({ src, name, alt, eager = false, showLabel = true }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (src && !failed) {
    return <img src={src} alt={alt || name} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />;
  }
  const h = hash(name);
  const [a, b] = PALETTES[h % PALETTES.length];
  const towers = 3 + (h % 3);
  return (
    <div className="ph" role="img" aria-label={`${name}: foto não disponível`}>
      <div className="ph-art" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}>
        <svg viewBox="0 0 200 160" aria-hidden="true">
          {Array.from({ length: towers }).map((_, i) => {
            const w = 34;
            const x = 10 + i * 40;
            const ht = 60 + ((h >> (i * 3)) % 7) * 12;
            return (
              <g key={i}>
                <rect x={x} y={160 - ht} width={w} height={ht} rx="3" fill="rgba(255,255,255,0.10)" />
                {Array.from({ length: Math.floor(ht / 14) }).map((__, j) => (
                  <rect key={j} x={x + 6} y={160 - ht + 8 + j * 14} width={w - 12} height="5" rx="1.5" fill="rgba(255,255,255,0.16)" />
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="ph-initials">{initials(name)}</div>
      {showLabel && <div className="ph-label">Imagem não disponível</div>}
    </div>
  );
}

export function StatusBadge({ status, solid }) {
  if (!status) return null;
  return (
    <span className={`badge ${solid ? 'solid' : `tone-${STATUS_TONE[status] || 'gray'}`}`}>
      {!solid && <span className="dot" />}
      <span style={{ color: solid ? undefined : 'var(--ink)' }}>{status}</span>
    </span>
  );
}

export function Toast({ msg, onDone }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [msg, onDone]);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export function Skeleton({ h = 16, w = '100%', r = 8, style }) {
  return <div className="sk" style={{ height: h, width: w, borderRadius: r, ...style }} />;
}

export function useOutsideClose(ref, open, onClose) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [ref, open, onClose]);
}
