import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { groupsApi } from '../../../api/resources';
import { useToast } from '../../../context/ToastContext';
import { useFriends } from '../../../hooks/resources/useFriends';
import { fmt } from '../../../utils/format';
import { IconPencil } from '../../../components/icons';
import NewGroupModal from '../../../global/modals/friends/shared/NewGroupModal';

export default function Groups() {
  const { friends } = useFriends();
  const { showError } = useToast();
  const [groups, setGroups] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await groupsApi.list();
      setGroups(res.groups);
    } catch (err) {
      showError(err.message || 'Não foi possível carregar os grupos.');
    }
  }, [showError]);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate() {
    setEditingGroup(null);
    setModalOpen(true);
  }

  function openEdit(e, group) {
    e.preventDefault();
    e.stopPropagation();
    setEditingGroup(group);
    setModalOpen(true);
  }

  return (
    <div className="screen">
      <div className="topbar">
        <div>
          <h1>Grupos</h1>
          <p className="page-sub">Mais momentos, menos cobranças.</p>
        </div>
        <div className="period" onClick={openCreate}>
          + novo grupo
        </div>
      </div>

      <div className="group-grid">
        {groups.length === 0 && <div className="empty-hint">Nenhum grupo ainda.</div>}
        {groups.map((g) => {
          const cls = g.my_balance > 0 ? 'pos' : g.my_balance < 0 ? 'neg' : '';
          const color = g.my_balance > 0 ? 'var(--teal)' : g.my_balance < 0 ? 'var(--brick)' : 'var(--ink-faint)';
          const sub = g.my_balance > 0 ? 'a receber' : g.my_balance < 0 ? 'você deve' : 'quites';
          return (
            <Link to={`/amigos/grupos/${g.id}`} className="group-card" key={g.id} style={{ position: 'relative' }}>
              <button
                type="button"
                className="group-config-trigger"
                style={{ position: 'absolute', top: 12, right: 12 }}
                onClick={(e) => openEdit(e, g)}
                aria-label="Editar grupo"
              >
                <IconPencil />
              </button>
              <div className="group-card-head">
                <div className="group-icon" style={{ background: `${g.color_hex}22`, color: g.color_hex }}>
                  {g.icon}
                </div>
              </div>
              <div className="group-name">{g.name}</div>
              <div className="group-members">{g.member_count} pessoas</div>
              <div className={`group-balance ${cls}`} style={{ color }}>
                {fmt(Math.abs(g.my_balance))}{' '}
                <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--ink-faint)' }}>{sub}</span>
              </div>
            </Link>
          );
        })}
      </div>

      <NewGroupModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        group={editingGroup}
        friends={friends}
        onSaved={() => {
          setModalOpen(false);
          load();
        }}
      />
    </div>
  );
}
