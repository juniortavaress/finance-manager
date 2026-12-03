import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { groupsApi } from '../../../api/resources';
import { useToast } from '../../../context/ToastContext';
import { useFriends } from '../../../hooks/resources/useFriends';
import { useAccounts } from '../../../hooks/resources/useAccounts';
import { useCategories } from '../../../hooks/resources/useCategories';
import { checkingAccounts as filterChecking, creditCardAccounts as filterCreditCard } from '../../../utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../../utils/categories';
import { onFriendsAction } from '../../../utils/friendsActions';
import { fmt } from '../../../utils/format';
import SharedExpenseModal from '../../../global/modals/friends/shared/SharedExpenseModal';
import SettleUpModal from '../../../global/modals/friends/shared/SettleUpModal';
import RegisterReceiptModal from '../../../global/modals/friends/shared/RegisterReceiptModal';
import ChargeModal from '../../../global/modals/friends/shared/ChargeModal';
import NewGroupModal from '../../../global/modals/friends/shared/NewGroupModal';
import ConfirmDeleteModal from '../../../global/modals/shared/ConfirmDeleteModal';
import AddGroupMemberModal from '../../../global/modals/friends/group-detail/AddGroupMemberModal';
import { periodLabel } from '../friendsUi';
import GroupExpensesTab from './components/GroupExpensesTab';
import GroupBalancesTab from './components/GroupBalancesTab';
import GroupStatsTab from './components/GroupStatsTab';
import GroupSettingsTab from './components/GroupSettingsTab';

const ArrowBack = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 6l-6 6 6 6" />
  </svg>
);

export default function GroupDetail() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { friends, reload: reloadFriends } = useFriends();
  const { accounts, reload: reloadAccounts } = useAccounts();
  const { categories, reload: reloadCategories } = useCategories();
  const checkingAccounts = useMemo(() => filterChecking(accounts), [accounts]);
  const creditCardAccounts = useMemo(() => filterCreditCard(accounts), [accounts]);
  const expenseCategories = useMemo(() => filterExpense(categories), [categories]);
  const incomeCategories = useMemo(() => filterIncome(categories), [categories]);
  const reloadAll = useCallback(
    () => Promise.all([reloadFriends(), reloadAccounts(), reloadCategories()]),
    [reloadFriends, reloadAccounts, reloadCategories]
  );
  const { showSuccess, showError } = useToast();

  const [group, setGroup] = useState(null);
  const [tab, setTab] = useState('despesas');
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [settleTarget, setSettleTarget] = useState(null);
  const [receiptTarget, setReceiptTarget] = useState(null);
  const [chargeTarget, setChargeTarget] = useState(null);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await groupsApi.get(groupId);
      setGroup(res.group);
    } catch (err) {
      showError(err.message || 'Não foi possível carregar o grupo.');
    }
  }, [groupId, showError]);

  useEffect(() => {
    load();
  }, [load]);

  const myId = user?.id;
  const cur = group?.currency || 'BRL';
  const money = useCallback((v) => fmt(v, cur), [cur]);
  const members = useMemo(() => group?.members || [], [group]);
  const userOf = useCallback((id) => members.find((m) => m.user_id === id)?.user, [members]);
  const nameOf = useCallback((id) => (id === myId ? 'Você' : userOf(id)?.name?.split(' ')[0] || ''), [myId, userOf]);

  const expenses = useMemo(
    () =>
      (group?.shared_expenses || [])
        .slice()
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.created_at < b.created_at ? 1 : -1)),
    [group]
  );
  const myBalance = members.find((m) => m.user_id === myId)?.balance || 0;
  const transfers = useMemo(() => (group?.original_debts || []).slice().sort((a, b) => b.amount - a.amount), [group]);
  const myTransfers = useMemo(
    () => transfers.filter((t) => t.from_user_id === myId || t.to_user_id === myId),
    [transfers, myId]
  );

  const openExpense = useCallback((e) => {
    setEditingExpense(e || null);
    setExpenseOpen(true);
  }, []);

  const startSettle = useCallback(() => {
    const t = myTransfers.find((x) => x.from_user_id === myId) || myTransfers[0];
    if (!t) return showError('Não há nada para acertar neste grupo.');
    if (t.from_user_id === myId) {
      setSettleTarget({ toUserId: t.to_user_id, amount: t.amount, name: userOf(t.to_user_id)?.name });
    } else {
      setReceiptTarget({ fromUserId: t.from_user_id, amount: t.amount, name: userOf(t.from_user_id)?.name });
    }
  }, [myTransfers, myId, userOf, showError]);

  useEffect(
    () =>
      onFriendsAction((action) => {
        if (action === 'expense') openExpense(null);
        else if (action === 'settle') startSettle();
      }),
    [openExpense, startSettle]
  );

  if (!group) return <div className="screen" />;

  const balanceColor = myBalance > 0 ? 'var(--teal)' : myBalance < 0 ? 'var(--brick)' : 'var(--ink-faint)';
  const balanceLabel = myBalance > 0 ? 'você tem a receber' : myBalance < 0 ? 'você deve' : 'tudo acertado';
  const isAdmin = group.created_by === myId;
  const owes = myBalance < 0;
  const quite = members.every((m) => Math.abs(m.balance) < 0.005);
  const candidates = friends.filter((f) => !members.some((m) => m.user_id === f.id));

  async function patch(data, okMsg) {
    try {
      await groupsApi.update(groupId, data);
      if (okMsg) showSuccess(okMsg);
      await load();
    } catch (err) {
      showError(err.message || 'Não foi possível salvar.');
    }
  }

  async function handleRemoveMember(memberUserId) {
    try {
      await groupsApi.removeMember(groupId, memberUserId);
      showSuccess('Membro removido.');
      load();
    } catch (err) {
      showError(err.message || 'Não foi possível remover esse membro.');
    }
  }

  async function handleLeave() {
    await groupsApi.leave(groupId);
    showSuccess('Você saiu do grupo.');
    navigate('/amigos?aba=grupos');
  }

  async function handleDelete() {
    await groupsApi.remove(groupId);
    showSuccess('Grupo excluído.');
    navigate('/amigos?aba=grupos');
  }

  async function handleArchive() {
    const archiving = !group.archived;
    await patch({ archived: archiving }, archiving ? 'Grupo arquivado.' : 'Grupo reativado.');
    if (archiving) navigate('/amigos?aba=grupos');
  }

  function chargeMember(t) {
    const u = userOf(t.from_user_id);
    setChargeTarget({
      id: t.from_user_id,
      name: u?.name || '',
      email: u?.email,
      balance: t.amount,
      balance_breakdown: [{ group_id: groupId, group_name: group.name, amount: t.amount, currency: cur }],
    });
  }

  const done = () => {
    load();
    reloadAll();
  };

  const tabs = [
    ['despesas', 'Despesas', expenses.length],
    ['saldos', 'Saldos', 0],
    ['stats', 'Estatísticas', 0],
    ['config', 'Configurações', 0],
  ];

  return (
    <div className="screen">
      <button type="button" className="am-back" onClick={() => navigate('/amigos?aba=grupos')}>
        <ArrowBack /> Grupos
      </button>

      <div className="am-hero">
        <div className="am-hero-l">
          <span className="am-g-ic" style={{ width: 56, height: 56, borderRadius: 12, background: group.color_hex, fontSize: 26 }}>
            {group.icon}
          </span>
          <div style={{ minWidth: 0 }}>
            <h1>{group.name}</h1>
            <p>
              {periodLabel(group.period_start, group.period_end)} · {cur} · {expenses.length}{' '}
              {expenses.length === 1 ? 'despesa' : 'despesas'}
              {group.archived && (
                <span className="am-tag" style={{ marginLeft: 8 }}>
                  arquivado
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="am-hero-r">
          <div className="am-lbl">Seu saldo</div>
          <div className="big" style={{ color: balanceColor }}>
            {myBalance === 0 ? 'Quite' : money(Math.abs(myBalance))}
          </div>
          <div className="am-mini" style={{ marginTop: 2 }}>
            {balanceLabel}
          </div>
        </div>
      </div>

      <div className="am-tabs">
        {tabs.map(([k, label, n]) => (
          <button type="button" key={k} className={`am-tab${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>
            {label}
            {n > 0 && <span className="am-cnt">{n}</span>}
          </button>
        ))}
      </div>

      {tab === 'despesas' && (
        <GroupExpensesTab expenses={expenses} myId={myId} money={money} nameOf={nameOf} onOpen={openExpense} />
      )}
      {tab === 'saldos' && (
        <GroupBalancesTab
          transfers={transfers}
          myTransfers={myTransfers}
          members={members}
          expenses={expenses}
          myId={myId}
          money={money}
          nameOf={nameOf}
          userOf={userOf}
          onPay={(t) => setSettleTarget({ toUserId: t.to_user_id, amount: t.amount, name: userOf(t.to_user_id)?.name })}
          onCharge={chargeMember}
        />
      )}
      {tab === 'stats' && (
        <GroupStatsTab expenses={expenses} members={members} myId={myId} money={money} nameOf={nameOf} onOpen={openExpense} />
      )}
      {tab === 'config' && (
        <GroupSettingsTab
          group={group}
          members={members}
          myId={myId}
          isAdmin={isAdmin}
          owes={owes}
          quite={quite}
          owedText={money(Math.abs(myBalance))}
          onPatch={patch}
          onAddMember={() => setAddMemberOpen(true)}
          onRemoveMember={handleRemoveMember}
          onEdit={() => setEditOpen(true)}
          onLeave={() => setLeaveOpen(true)}
          onArchive={handleArchive}
          onDelete={() => setDeleteOpen(true)}
        />
      )}

      <SharedExpenseModal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        expense={editingExpense}
        groupId={groupId}
        groupMembers={members}
        currency={cur}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        expenseCategories={expenseCategories}
        onSaved={() => {
          setExpenseOpen(false);
          done();
        }}
        onDeleted={() => {
          setExpenseOpen(false);
          done();
        }}
      />

      <SettleUpModal
        open={!!settleTarget}
        onClose={() => setSettleTarget(null)}
        groupId={groupId}
        friendUserId={settleTarget?.toUserId}
        counterpartyName={settleTarget?.name}
        suggestedAmount={settleTarget?.amount}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        expenseCategories={expenseCategories}
        onSaved={() => {
          setSettleTarget(null);
          done();
        }}
      />

      <RegisterReceiptModal
        open={!!receiptTarget}
        onClose={() => setReceiptTarget(null)}
        groupId={groupId}
        friendUserId={receiptTarget?.fromUserId}
        counterpartyName={receiptTarget?.name}
        suggestedAmount={receiptTarget?.amount}
        checkingAccounts={checkingAccounts}
        incomeCategories={incomeCategories}
        onSaved={() => {
          setReceiptTarget(null);
          done();
        }}
      />

      <ChargeModal
        open={!!chargeTarget}
        onClose={() => setChargeTarget(null)}
        friend={chargeTarget}
        currency={cur}
        onDone={() => setChargeTarget(null)}
      />

      <AddGroupMemberModal
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        groupId={groupId}
        candidates={candidates}
        onAdded={() => {
          setAddMemberOpen(false);
          load();
        }}
      />

      <ConfirmDeleteModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Excluir grupo"
        message="Tem certeza que deseja excluir este grupo? Apaga tudo para todos e não pode ser desfeito."
      />

      <ConfirmDeleteModal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        onConfirm={handleLeave}
        title="Sair do grupo"
        message="Você sai do grupo e ele continua para os outros membros."
        confirmLabel="Sair"
        confirmingLabel="Saindo..."
      />

      <NewGroupModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        group={group}
        friends={friends}
        onSaved={() => {
          setEditOpen(false);
          load();
        }}
      />
    </div>
  );
}
