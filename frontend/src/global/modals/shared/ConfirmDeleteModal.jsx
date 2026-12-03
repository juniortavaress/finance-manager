import { useState } from 'react';
import ModalBase from '../base/ModalBase';
import { useToast } from '../../../context/ToastContext';

/**
 * Modal de confirmacao generico para exclusao. Usado por todos os modais com
 * acao de excluir: recebe titulo/mensagem/acao, e opcionalmente conteudo extra
 * via children (ex.: seletor de reatribuicao de categoria).
 */
export default function ConfirmDeleteModal({
  open,
  onClose,
  onConfirm,
  title = 'Excluir',
  message,
  confirmLabel = 'Excluir',
  confirmingLabel = 'Excluindo...',
  confirmVariant = 'danger',
  errorFallback = 'Erro ao excluir. Tente novamente.',
  loading = false,
  confirmDisabled = false,
  children,
}) {
  const { showError } = useToast();
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleConfirm() {
    setSubmitting(true);
    try {
      await onConfirm();
    } catch (err) {
      showError(err?.message || errorFallback);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <div className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </div>
          <button
            className={`btn btn-${confirmVariant}`}
            type="button"
            onClick={handleConfirm}
            disabled={loading || submitting || confirmDisabled}
          >
            {submitting ? confirmingLabel : confirmLabel}
          </button>
        </>
      }
    >
      {loading ? (
        <p style={{ fontSize: 13.5, color: 'var(--ink-soft)' }}>Verificando...</p>
      ) : (
        <>
          {message && (
            <p style={{ fontSize: 13.5, color: 'var(--ink-soft)', marginBottom: children ? 14 : 0 }}>{message}</p>
          )}
          {children}
        </>
      )}
    </ModalBase>
  );
}
