// Modal para adicionar um membro a um grupo.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { useEffect, useState } from 'react';
import { groupsApi } from '../../../../../api/resources';
import { useToast } from '../../../toast/ToastContext';
import ModalBase from '../../ModalBase';
import EmptyState from '../../../../components/feedback/EmptyState';
import { IconUsers } from '../../../../components/icons/index';
import ParticipantPicker from '../shared/ParticipantPicker';

export default function AddGroupMemberModal({ open, onClose, onAdded, groupId, candidates }) {
  const { showSuccess, showError } = useToast();
  const [memberIds, setMemberIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMemberIds([]);
  }, [open]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await Promise.all(memberIds.map((id) => groupsApi.addMember(groupId, id)));
      showSuccess('Membros adicionados.');
      onAdded?.();
    } catch (err) {
      showError(err.message || 'Não foi possível adicionar os membros.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalBase open={open} onClose={onClose} title="Adicionar membros" onSubmit={handleSubmit}
      footer={
        <>
          <div className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </div>
          <button className="btn btn-primary" type="submit" disabled={submitting || memberIds.length === 0}>
            {submitting ? 'Adicionando...' : 'Adicionar'}
          </button>
        </>
      }
    >
      {candidates.length === 0 ? (
        <div className="empty-card"><EmptyState icon={IconUsers} title="Todos os seus amigos já estão no grupo" /></div>
      ) : (
        <div className="field">
          <label>Amigos</label>
          <ParticipantPicker candidates={candidates} selectedIds={memberIds} onChange={setMemberIds} />
        </div>
      )}
    </ModalBase>
  );
}
