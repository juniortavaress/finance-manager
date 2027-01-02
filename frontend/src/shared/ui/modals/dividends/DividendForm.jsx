// Casca dos formulários de provento: título, subtítulo, excluir e Cancelar/Salvar.
// Usado por:
//   - shared/ui/modals/dividends/DividendModal.jsx
//   - shared/ui/modals/dividends/DividendScheduleModal.jsx

import ModalBase from '../ModalBase';
import { IconTrash } from '../../../components/icons';

/** Casca dos formularios de provento: titulo/subtitulo, campos e acoes padrao do ModalBase. */
export default function DividendForm({ open, title, subtitle, onClose, onDelete, onSubmit, submitting, outside, children }) {
  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title={
        <>
          {title}
          {subtitle && <small className="dv-form-subtitle">{subtitle}</small>}
        </>
      }
      onSubmit={onSubmit}
      headActions={
        onDelete ? (
          <button type="button" className="modal-delete-trigger" aria-label="Excluir" onClick={onDelete}>
            <IconTrash />
          </button>
        ) : null
      }
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Salvando...' : 'Salvar'}
          </button>
        </>
      }
      outside={outside}
    >
      <div className="dv-form-fields">{children}</div>
    </ModalBase>
  );
}
