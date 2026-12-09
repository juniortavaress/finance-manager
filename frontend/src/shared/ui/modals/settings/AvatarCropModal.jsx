// Modal para escolher a parte da foto de perfil: arrastar para posicionar e zoom; salva um quadrado de 256px.
// Usado por: pages/settings/Settings.jsx

import { useEffect, useRef, useState } from 'react';
import ModalBase from '../ModalBase';

const VIEW = 260; // lado da área de recorte na tela (o círculo)
const OUTPUT = 256; // lado da imagem salva
const MAX_ZOOM = 4;

function clamp(value, limit) {
  return Math.max(-limit, Math.min(limit, value));
}

export default function AvatarCropModal({ file, onClose, onConfirm }) {
  const [src, setSrc] = useState(null);
  const [natural, setNatural] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const imgRef = useRef(null);
  const drag = useRef(null);
  const pointers = useRef(new Map());

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setSrc(url);
    setNatural(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setError('');
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Escala em que a imagem cobre o círculo inteiro (zoom 1).
  const base = natural ? VIEW / Math.min(natural.w, natural.h) : 1;
  const scale = base * zoom;
  const width = natural ? natural.w * scale : 0;
  const height = natural ? natural.h * scale : 0;

  function limited(next, s = scale) {
    if (!natural) return next;
    return {
      x: clamp(next.x, (natural.w * s - VIEW) / 2),
      y: clamp(next.y, (natural.h * s - VIEW) / 2),
    };
  }

  function changeZoom(nextZoom) {
    const z = Math.max(1, Math.min(MAX_ZOOM, nextZoom));
    // Mantém o ponto do centro no lugar ao aproximar/afastar.
    const ratio = z / zoom;
    setZoom(z);
    setOffset((o) => limited({ x: o.x * ratio, y: o.y * ratio }, base * z));
  }

  function handlePointerDown(e) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { x: e.clientX, y: e.clientY, pinch: null };
  }

  function handlePointerMove(e) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      // Pinça no celular: a distância entre os dedos muda o zoom.
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (drag.current?.pinch) changeZoom(zoom * (dist / drag.current.pinch));
      drag.current = { ...drag.current, pinch: dist };
      return;
    }
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY, pinch: null };
    setOffset((o) => limited({ x: o.x + dx, y: o.y + dy }));
  }

  function handlePointerUp(e) {
    pointers.current.delete(e.pointerId);
    const rest = [...pointers.current.values()][0];
    drag.current = rest ? { x: rest.x, y: rest.y, pinch: null } : null;
  }

  function handleWheel(e) {
    changeZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  }

  async function handleSave() {
    if (!natural) return;
    setSaving(true);
    setError('');
    try {
      const side = VIEW / scale;
      const sx = natural.w / 2 - offset.x / scale - side / 2;
      const sy = natural.h / 2 - offset.y / scale - side / 2;
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT;
      canvas.height = OUTPUT;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgRef.current, sx, sy, side, side, 0, 0, OUTPUT, OUTPUT);
      // WebP quando o navegador suporta; senão ele devolve PNG, que o servidor também aceita.
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
      if (!blob) throw new Error('Não foi possível preparar a foto.');
      await onConfirm(blob);
    } catch (err) {
      setError(err.message || 'Não foi possível salvar a foto.');
      setSaving(false);
    }
  }

  return (
    <ModalBase
      open={!!file}
      onClose={saving ? () => {} : onClose}
      title="Ajustar foto"
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!natural || saving}>
            {saving ? 'Salvando...' : 'Salvar foto'}
          </button>
        </>
      }
    >
      <div className="avatar-crop">
        <div
          className="avatar-crop-stage"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        >
          {src && (
            <img
              ref={imgRef}
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => setError('Não foi possível abrir essa imagem.')}
              style={{
                width,
                height,
                transform: `translate(${(VIEW - width) / 2 + offset.x}px, ${(VIEW - height) / 2 + offset.y}px)`,
                visibility: natural ? 'visible' : 'hidden',
              }}
            />
          )}
          <div className="avatar-crop-ring" />
        </div>
        <input
          className="avatar-crop-zoom"
          type="range"
          min="1"
          max={MAX_ZOOM}
          step="0.01"
          value={zoom}
          onChange={(e) => changeZoom(Number(e.target.value))}
          aria-label="Zoom"
          disabled={!natural}
        />
        <p className="avatar-crop-hint">Arraste para posicionar e use o zoom para aproximar.</p>
        {error && <p className="avatar-crop-error">{error}</p>}
      </div>
    </ModalBase>
  );
}
