import { IconCheck, IconPencil } from '../../../../components/icons';
import ModalBase from '../../base/ModalBase';

export default function GroupConfigModal({
  open,
  onClose,
  simplified,
  onToggleSimplified,
  onEditGroup,
  onDeleteGroup,
  deleteDisabled,
}) {
  if (!open) return null;

  return (
    <ModalBase open={open} onClose={onClose} title="Configurações do grupo" size="sm">
      <button type="button" className="group-config-item" onClick={onEditGroup}>
        <span>Editar nome, ícone e cor</span>
        <IconPencil style={{ width: 14, height: 14, color: 'var(--ink-faint)' }} />
      </button>
      <button type="button" className="group-config-item" onClick={onToggleSimplified}>
        <span>Simplificar dívidas</span>
        {simplified && <IconCheck style={{ width: 14, height: 14, color: 'var(--teal)' }} />}
      </button>
      <button
        type="button"
        className="group-config-item danger"
        disabled={deleteDisabled}
        title={deleteDisabled ? 'Quite todos os saldos antes de excluir o grupo' : ''}
        onClick={onDeleteGroup}
      >
        Excluir grupo
      </button>
    </ModalBase>
  );
}
