// Casca única de todos os modais: overlay, cabeçalho, rodapé, ESC, clique fora e trava de scroll.
// Usado por: vários arquivos (31 no total)

import { useEffect, useRef } from 'react';

// Conta quantos ModalBase estao abertos ao mesmo tempo (ex: um modal de
// confirmacao aberto por cima de outro modal) para so destravar o scroll
// do body quando o ultimo deles fechar.
let openModalCount = 0;

const SIZE_CLASS = { sm: ' modal-sm', md: '', lg: ' modal-lg' };

/**
 * Casca unica de todos os modais do app (overlay, ESC, clique fora e trava de scroll
 * ja estao aqui dentro). Cobre so a area de conteudo (a barra
 * lateral continua visivel e utilizavel -- ver `.app-shell .modal-overlay` em
 * modal.css), trava o scroll da pagina, fecha com ESC / clique fora e tem o "X"
 * que gira ao passar o mouse. Cada modal so informa o que muda:
 *
 *  - title:       titulo do cabecalho
 *  - size:        'sm' | 'md' (padrao) | 'lg'
 *  - headActions: botoes extras ao lado do "X" (ex.: lixeira)
 *  - onSubmit:    se vier, corpo + rodape viram um <form>
 *  - scroll:      corpo com altura limitada que rola por dentro
 *  - footer:      conteudo do rodape (botoes de acao)
 *  - outside:     modais filhos (ex.: confirmacao de exclusao), fora da casca
 */
export default function ModalBase({
  open,
  onClose,
  title,
  size = 'md',
  headActions,
  onSubmit,
  scroll = false,
  footer,
  outside,
  children,
}) {
  const mouseDownOnOverlay = useRef(false);

  // ESC fecha o modal.
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  // Trava o scroll da pagina enquanto houver modal aberto.
  useEffect(() => {
    if (!open) return;
    openModalCount += 1;
    document.body.style.overflow = 'hidden';
    return () => {
      openModalCount -= 1;
      if (openModalCount === 0) document.body.style.overflow = '';
    };
  }, [open]);

  if (!open) return null;

  // Fechar ao clicar fora, protegido contra arrastar/selecionar texto e soltar fora.
  function handleMouseDown(e) {
    mouseDownOnOverlay.current = e.target === e.currentTarget;
  }

  function handleMouseUp(e) {
    if (mouseDownOnOverlay.current && e.target === e.currentTarget) onClose();
    mouseDownOnOverlay.current = false;
  }

  const Body = onSubmit ? 'form' : 'div';
  const bodyProps = onSubmit ? { onSubmit } : {};

  return (
    <div className="modal-overlay active" onMouseDown={handleMouseDown} onMouseUp={handleMouseUp}>
      <div className={`modal${SIZE_CLASS[size] ?? ''}`}>
        <div className="modal-head">
          <h2>{title}</h2>
          <div className="modal-head-actions">
            {headActions}
            <button type="button" className="modal-close" aria-label="Fechar" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>
        <Body {...bodyProps}>
          <div className={`modal-body${scroll ? ' modal-body-scroll' : ''}`}>{children}</div>
          {footer && <div className="modal-actions modal-actions-footer">{footer}</div>}
        </Body>
      </div>
      {outside}
    </div>
  );
}
