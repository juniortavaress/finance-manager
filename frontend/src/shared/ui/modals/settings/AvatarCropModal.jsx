// Modal para escolher a parte da foto de perfil: a foto inteira fica parada e o círculo de seleção é arrastado e redimensionado; salva um quadrado de 256px.
// Usado por: pages/settings/Settings.jsx

import { useEffect, useRef, useState } from 'react';
import ModalBase from '../ModalBase';

const BOX = 300; // maior lado da foto na tela
const OUTPUT = 256; // lado da imagem salva
const MIN_SIZE = 48; // menor círculo de seleção, em px da tela

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export default function AvatarCropModal({ file, onClose, onConfirm }) {
  const [src, setSrc] = useState(null);
  const [view, setView] = useState(null); // { w, h, natW, natH }: foto na tela e tamanho real
  const [sel, setSel] = useState(null); // { x, y, size }: quadrado do círculo, em px da tela
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const imgRef = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setSrc(url);
    setView(null);
    setSel(null);
    setError('');
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function handleLoad(e) {
    const natW = e.currentTarget.naturalWidth;
    const natH = e.currentTarget.naturalHeight;
    const fit = Math.min(BOX / natW, BOX / natH);
    const w = Math.round(natW * fit);
    const h = Math.round(natH * fit);
    const size = Math.round(Math.min(w, h) * 0.8);
    setView({ w, h, natW, natH });
    setSel({ x: (w - size) / 2, y: (h - size) / 2, size });
  }

  function startDrag(mode, e) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, startX: e.clientX, startY: e.clientY, from: sel };
  }

  function handlePointerMove(e) {
    const d = drag.current;
    if (!d || !view) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.mode === 'move') {
      setSel({
        ...d.from,
        x: clamp(d.from.x + dx, 0, view.w - d.from.size),
        y: clamp(d.from.y + dy, 0, view.h - d.from.size),
      });
      return;
    }
    // Alça: o canto de cima/esquerda fica parado e o círculo cresce/encolhe até a borda da foto.
    const max = Math.min(view.w - d.from.x, view.h - d.from.y);
    const size = clamp(d.from.size + (dx + dy) / 2, Math.min(MIN_SIZE, max), max);
    setSel({ ...d.from, size });
  }

  function endDrag() {
    drag.current = null;
  }

  async function handleSave() {
    if (!view || !sel) return;
    setSaving(true);
    setError('');
    try {
      const ratio = view.natW / view.w;
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT;
      canvas.height = OUTPUT;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgRef.current, sel.x * ratio, sel.y * ratio, sel.size * ratio, sel.size * ratio, 0, 0, OUTPUT, OUTPUT);
      // WebP quando o navegador suporta; senão ele devolve PNG, que o servidor também aceita.
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
      if (!blob) throw new Error('Não foi possível preparar a foto.');
      await onConfirm(blob);
    } catch (err) {
      setError(err.message || 'Não foi possível salvar a foto.');
      setSaving(false);
    }
  }

  // Alça na borda do círculo, a 45° para baixo/direita.
  const handleOffset = sel ? sel.size / 2 + (sel.size / 2) * Math.SQRT1_2 : 0;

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
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!sel || saving}>
            {saving ? 'Salvando...' : 'Salvar foto'}
          </button>
        </>
      }
    >
      <div className="avatar-crop">
        <div
          className="avatar-crop-stage"
          style={view ? { width: view.w, height: view.h } : { width: BOX, height: BOX }}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {src && (
            <img
              ref={imgRef}
              src={src}
              alt=""
              draggable={false}
              onLoad={handleLoad}
              onError={() => setError('Não foi possível abrir essa imagem.')}
              style={{ visibility: view ? 'visible' : 'hidden' }}
            />
          )}
          {sel && (
            <>
              <div
                className="avatar-crop-ring"
                style={{ left: sel.x, top: sel.y, width: sel.size, height: sel.size }}
                onPointerDown={(e) => startDrag('move', e)}
              />
              <div
                className="avatar-crop-handle"
                style={{ left: sel.x + handleOffset, top: sel.y + handleOffset }}
                onPointerDown={(e) => startDrag('resize', e)}
                title="Arraste para mudar o tamanho"
              />
            </>
          )}
        </div>
        <p className="avatar-crop-hint">Arraste o círculo para escolher a parte da foto e a bolinha para mudar o tamanho.</p>
        {error && <p className="avatar-crop-error">{error}</p>}
      </div>
    </ModalBase>
  );
}
