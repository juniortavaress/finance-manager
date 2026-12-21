// Troca o tooltip nativo (title) pela bolha com a identidade visual do app.
// Usado por: app/Providers.jsx

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const SHOW_DELAY_MS = 300;
const GAP = 8;

/**
 * Troca o tooltip nativo do navegador (atributo `title`) por uma bolha com a
 * identidade visual do app. Funciona para qualquer elemento com `title` ou
 * `data-tooltip`, no hover e no foco do teclado, entao basta escrever
 * `<button title="Excluir">`: nao e preciso embrulhar nada. Montar uma vez, no App.
 * Clicar ou tocar fecha a dica e nao a reabre (no celular o toque simula um
 * hover e o botao clicado ganha foco; sem isso a bolha ficava por cima do modal).
 */
export default function TooltipProvider() {
  const [tip, setTip] = useState(null); // { text, rect }
  const timer = useRef(null);
  const current = useRef(null);
  const lastPointer = useRef('mouse');

  useEffect(() => {
    function hide() {
      clearTimeout(timer.current);
      current.current = null;
      setTip(null);
    }

    function trackPointer(e) {
      lastPointer.current = e.pointerType || 'mouse';
    }

    function show(e) {
      // Toque nao tem hover: o mouseover que o navegador simula depois do toque nao abre a dica.
      if (e.type === 'mouseover' && lastPointer.current !== 'mouse') return;
      const el = e.target instanceof Element ? e.target.closest('[title], [data-tooltip]') : null;
      if (!el || el === current.current) return;
      // Foco por clique/toque nao abre a dica; so' o foco pelo teclado (Tab).
      if (e.type === 'focusin' && !el.matches(':focus-visible')) return;
      // Guarda o texto e tira o `title` para o navegador nao mostrar o dele.
      if (el.hasAttribute('title')) {
        const title = el.getAttribute('title');
        el.removeAttribute('title');
        if (title) el.dataset.tooltip = title;
      }
      const text = el.dataset.tooltip;
      if (!text) return;
      hide();
      current.current = el;
      timer.current = setTimeout(() => setTip({ text, rect: el.getBoundingClientRect() }), SHOW_DELAY_MS);
    }

    function leave(e) {
      if (current.current && !(e.relatedTarget instanceof Node && current.current.contains(e.relatedTarget))) hide();
    }

    document.addEventListener('mouseover', show);
    document.addEventListener('focusin', show);
    document.addEventListener('mouseout', leave);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', trackPointer, true);
    document.addEventListener('pointerover', trackPointer, true);
    document.addEventListener('mousedown', hide, true);
    document.addEventListener('click', hide, true);
    document.addEventListener('keydown', hide, true);
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('mouseover', show);
      document.removeEventListener('focusin', show);
      document.removeEventListener('mouseout', leave);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', trackPointer, true);
      document.removeEventListener('pointerover', trackPointer, true);
      document.removeEventListener('mousedown', hide, true);
      document.removeEventListener('click', hide, true);
      document.removeEventListener('keydown', hide, true);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  if (!tip) return null;
  const { rect, text } = tip;
  const above = rect.top > 48;
  const style = {
    left: Math.min(Math.max(rect.left + rect.width / 2, 12), window.innerWidth - 12),
    ...(above ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
  };
  // Texto com quebras de linha vira um bloco: a 1a linha e' o titulo e as
  // outras, "rotulo<TAB>valor", ficam uma por linha com o valor a direita.
  const lines = text.split('\n');
  const multi = lines.length > 1;
  return createPortal(
    <div className={`tooltip-bubble${multi ? ' multi' : ''}`} role="tooltip" style={style}>
      {multi
        ? lines.map((line, i) => {
            if (i === 0) return <div key={i} className="tooltip-head">{line}</div>;
            const [label, value] = line.split('\t');
            return (
              <div key={i} className="tooltip-line">
                <span>{label}</span>
                {value != null && <b className="num">{value}</b>}
              </div>
            );
          })
        : text}
    </div>,
    document.body
  );
}
