import ModalBase from '../ModalBase';
import { DeleteButton } from '../../../pages/investments/dividends/components/icons';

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
      headActions={onDelete ? <DeleteButton onClick={onDelete} /> : null}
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
      {children}
    </ModalBase>
  );
}
