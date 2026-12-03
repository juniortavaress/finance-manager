import ModalShell from '../../../components/modals/ModalShell';

const SIZE_CLASS = { sm: ' modal-sm', md: '', lg: ' modal-lg' };

/**
 * Casca unica de todos os modais do app. Cobre so a area de conteudo (a barra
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
  if (!open) return null;

  const Body = onSubmit ? 'form' : 'div';
  const bodyProps = onSubmit ? { onSubmit } : {};

  return (
    <ModalShell open={open} onClose={onClose}>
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
    </ModalShell>
  );
}
