// Página Amigos (/amigos): visão geral com abas de pessoas, grupos, pendências e atividade.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { friendsApi, sharedExpensesApi, settlementsApi, groupsApi } from '../../../api/resources';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { useFriends } from '../hooks/useFriends';
import { useAccounts } from '../../../shared/hooks/resources/useAccounts';
import { useCategories } from '../../../shared/hooks/resources/useCategories';
import { checkingAccounts as filterChecking, creditCardAccounts as filterCreditCard } from '../../../shared/utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../../shared/utils/categories';
import { onFriendsAction } from '../../../shared/utils/friendsActions';
import { fmt } from '../../../shared/utils/format';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import { IconBell, IconCheck, IconUser, IconUsers } from '../../../shared/components/icons/index';
import SharedExpenseModal from '../../../shared/ui/modals/friends/shared/SharedExpenseModal';
import SettleModal from '../../../shared/ui/modals/friends/shared/SettleModal';
import NewGroupModal from '../../../shared/ui/modals/friends/shared/NewGroupModal';
import PendingModal from '../../../shared/ui/modals/friends/overview/PendingModal';
import AddFriendModal from '../../../shared/ui/modals/friends/friends-list/AddFriendModal';
import PendingPaymentCard from './components/PendingPaymentCard';
import PersonRow from './components/PersonRow';
import ActivityTab from './components/ActivityTab';
import { GroupCard, GroupRow } from './components/GroupCards';
import ChargeModal from '../../../shared/ui/modals/friends/shared/ChargeModal';
import ModalBase from '../../../shared/ui/modals/ModalBase';
import { avatarColors, initials, personState } from '../../../shared/utils/friends/friendsUi';
import AnimatedNumber from '../../../shared/components/charts/AnimatedNumber';

const TABS = ['visao', 'pessoas', 'grupos', 'atividade'];
const PEOPLE_FILTERS = [
  ['todos', 'Todos'],
  ['recebe', 'Te devem'],
  ['deve', 'Você deve'],
  ['quite', 'Quites'],
];

// Os grupos sobrevivem a remontagem da tela (ex.: ao ocultar/mostrar valores), sem piscar a lista.
let groupsCache = [];

export default function FriendsOverview() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('aba')) ? params.get('aba') : 'visao';
  const [peopleFilter, setPeopleFilter] = useState('todos');
  const [groupFilter, setGroupFilter] = useState('ativos');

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
  const [activity, setActivity] = useState([]);
  const [pendingPayments, setPendingPayments] = useState([]);
  const [pendingReceipts, setPendingReceipts] = useState([]);
  const [requests, setRequests] = useState({ sent: [], received: [] });
  const [allGroups, setAllGroups] = useState(groupsCache);
  const [charges, setCharges] = useState({ received: [], reminders: [] });
  const [chargeTarget, setChargeTarget] = useState(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [addFriendOpen, setAddFriendOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [expenseScope, setExpenseScope] = useState(null);
  const [settleTarget, setSettleTarget] = useState(null);
  const [settlePickerOpen, setSettlePickerOpen] = useState(false);
  const [confirmations, setConfirmations] = useState({ received: [], sent: [] });

  const load = useCallback(async () => {
    const [actRes, payRes, recRes, groupsRes, reqRes, chargesRes, confRes] = await Promise.all([
      friendsApi.activity(500),
      sharedExpensesApi.pendingPayments(),
      settlementsApi.pendingReceipts(),
      groupsApi.list(),
      friendsApi.requests(),
      friendsApi.charges(),
      settlementsApi.pendingConfirmations(),
    ]);
    setActivity(actRes.activity);
    setPendingPayments(payRes.shared_expenses);
    setPendingReceipts(recRes.settlements);
    groupsCache = groupsRes.groups;
    setAllGroups(groupsRes.groups);
    setRequests(reqRes);
    setCharges(chargesRes);
    setConfirmations(confRes);
  }, []);

  useEffect(() => {
    load().catch((err) => showError(err.message || 'Não foi possível carregar Amigos.'));
  }, [load, showError]);

  // Acoes do botao "+" global (ver QuickAddTransaction).
  useEffect(
    () =>
      onFriendsAction((action) => {
        if (action === 'expense') setExpenseScope({});
        else if (action === 'friend') setAddFriendOpen(true);
        else if (action === 'group') setGroupModalOpen(true);
        else if (action === 'settle') setSettlePickerOpen(true);
      }),
    []
  );

  function goTab(next) {
    setParams(next === 'visao' ? {} : { aba: next }, { replace: true });
  }

  function openPeople(filter) {
    setPeopleFilter(filter);
    goTab('pessoas');
  }

  async function handleLinkPayment(expenseId, accountId, categoryId) {
    try {
      await sharedExpensesApi.linkPayment(expenseId, accountId, categoryId);
      showSuccess('Pagamento vinculado com sucesso.');
      await Promise.all([load(), reloadAll()]);
    } catch (err) {
      showError(err.message || 'Não foi possível vincular o pagamento.');
    }
  }

  async function handleRecordReceipt(settlementId, accountId, categoryId) {
    try {
      await settlementsApi.recordReceipt(settlementId, accountId, categoryId);
      showSuccess('Recebimento registrado com sucesso.');
      await Promise.all([load(), reloadAll()]);
    } catch (err) {
      showError(err.message || 'Não foi possível registrar o recebimento.');
    }
  }

  async function answerSettlement(id, accept) {
    try {
      if (accept) await settlementsApi.confirm(id);
      else await settlementsApi.contest(id);
      showSuccess(accept ? 'Acerto confirmado.' : 'Acerto recusado.');
      await Promise.all([load(), reloadAll()]);
    } catch (err) {
      showError(err.message || 'Não foi possível responder ao acerto.');
    }
  }

  async function handleAccept(id) {
    try {
      await friendsApi.acceptRequest(id);
      showSuccess('Solicitação aceita.');
      await Promise.all([load(), reloadAll()]);
    } catch (err) {
      showError(err.message || 'Não foi possível aceitar.');
    }
  }

  async function handleCancelRequest(id) {
    try {
      await friendsApi.cancelRequest(id);
      await load();
    } catch (err) {
      showError(err.message || 'Não foi possível cancelar.');
    }
  }

  async function handleReject(id) {
    try {
      await friendsApi.rejectRequest(id);
      await load();
    } catch (err) {
      showError(err.message || 'Não foi possível recusar.');
    }
  }

  // Quem so tem saldo em outra moeda nao tem o que quitar em reais aqui: abre o detalhe.
  function payFriend(f) {
    if ((f.balance || 0) === 0) return openFriend(f);
    setSettleTarget({ friend: f, direction: 'pago' });
  }

  function receiveFriend(f) {
    if ((f.balance || 0) === 0) return openFriend(f);
    setSettleTarget({ friend: f, direction: 'recebi' });
  }

  async function dismissCharge(id) {
    try {
      await friendsApi.dismissCharge(id);
      await load();
    } catch (err) {
      showError(err.message || 'Não foi possível dispensar.');
    }
  }

  function openFriend(f) {
    navigate(`/amigos/${f.id}`);
  }

  function openGroup(g) {
    navigate(`/amigos/grupos/${g.id}`);
  }

  function openActivityItem(item) {
    const d = item.data;
    if (d.group_id) return navigate(`/amigos/grupos/${d.group_id}`);
    const other = d.friend_user_low_id === user?.id ? d.friend_user_high_id : d.friend_user_low_id;
    if (other) navigate(`/amigos/${other}`);
  }

  const totalReceber = friends.filter((f) => f.balance > 0).reduce((s, f) => s + f.balance, 0);
  const totalDeve = friends.filter((f) => f.balance < 0).reduce((s, f) => s + Math.abs(f.balance), 0);
  const saldoLiquido = totalReceber - totalDeve;
  const devoA = friends.filter((f) => f.balance < 0).length;
  const recebeDe = friends.filter((f) => f.balance > 0).length;

  const stats = [
    { label: 'A receber', color: 'var(--teal)', value: <AnimatedNumber value={totalReceber} format={fmt} />, sub: `de ${recebeDe} ${recebeDe === 1 ? 'pessoa' : 'pessoas'}`, open: () => openPeople('recebe'), on: tab === 'pessoas' && peopleFilter === 'recebe' },
    { label: 'A pagar', color: 'var(--brick)', value: <AnimatedNumber value={totalDeve} format={fmt} />, sub: `para ${devoA} ${devoA === 1 ? 'pessoa' : 'pessoas'}`, open: () => openPeople('deve'), on: tab === 'pessoas' && peopleFilter === 'deve' },
    {
      label: 'Saldo líquido',
      color: saldoLiquido >= 0 ? 'var(--teal)' : 'var(--brick)',
      value: <AnimatedNumber value={saldoLiquido} format={(v) => (v < 0 ? '− ' : '') + fmt(Math.abs(v))} />,
      valueColor: saldoLiquido < 0 ? 'var(--brick)' : undefined,
      sub: 'tudo somado',
      open: () => goTab('visao'),
      on: false,
    },
  ];

  const groups = useMemo(() => allGroups.filter((g) => !g.archived), [allGroups]);
  const archivedGroups = useMemo(() => allGroups.filter((g) => g.archived), [allGroups]);
  const pendingCount =
    requests.received.length + confirmations.received.length + pendingPayments.length + pendingReceipts.length + charges.received.length + charges.reminders.length;
  const toSettle = friends
    .filter((f) => personState(f) !== 'quite')
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  const people = friends.filter((f) => peopleFilter === 'todos' || personState(f) === peopleFilter);
  const countOf = (k) => friends.filter((f) => k === 'todos' || personState(f) === k).length;
  const tabLabels = [
    ['visao', 'Visão geral', 0],
    ['pessoas', 'Pessoas', friends.length],
    ['grupos', 'Grupos', groups.length],
    ['atividade', 'Atividade', 0],
  ];

  const personRow = (f, size, full = false) => (
    <PersonRow
      key={f.id}
      friend={f}
      size={size}
      full={full}
      onOpen={openFriend}
      onPay={payFriend}
      onReceive={receiveFriend}
      onCharge={setChargeTarget}
    />
  );

  return (
    <div className="screen">
      <div className="am-top">
        <div className="am-ttl">
          <span className="am-ico">
            <IconUsers />
          </span>
          <div>
            <h1>Amigos</h1>
            <p>Contas em dia, amizade também.</p>
          </div>
        </div>
        {pendingCount > 0 && (
          <button type="button" className="am-bell" onClick={() => setPendingOpen(true)} aria-label="Pendências" title="Pendências">
            <IconBell />
            <b>{pendingCount}</b>
          </button>
        )}
      </div>

      <div className="am-stats">
        {stats.map((s) => (
          <button type="button" key={s.label} className={`am-stat${s.on ? ' on' : ''}`} style={{ '--c': s.color }} onClick={s.open}>
            <div className="am-lbl">{s.label}</div>
            <div className="am-big" style={{ color: s.valueColor }}>{s.value}</div>
            <div className="am-sub">{s.sub}</div>
          </button>
        ))}
      </div>

      <div className="am-tabs">
        {tabLabels.map(([k, label, n]) => (
          <button type="button" key={k} className={`am-tab${tab === k ? ' on' : ''}`} onClick={() => goTab(k)}>
            {label}
            {n > 0 && <span className="am-cnt">{n}</span>}
          </button>
        ))}
        {tab === 'grupos' && (
          <div className="am-fl">
            {[
              ['ativos', 'Ativos', groups.length],
              ['arquivados', 'Arquivados', archivedGroups.length],
            ].map(([k, label, n]) => (
              <button type="button" key={k} className={`am-chip${groupFilter === k ? ' on' : ''}`} onClick={() => setGroupFilter(k)}>
                {label}
                <i>{n}</i>
              </button>
            ))}
          </div>
        )}
        {tab === 'pessoas' && (
          <div className="am-fl">
            {PEOPLE_FILTERS.map(([k, label]) => (
              <button type="button" key={k} className={`am-chip${peopleFilter === k ? ' on' : ''}`} onClick={() => setPeopleFilter(k)}>
                {label}
                <i>{countOf(k)}</i>
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'visao' && (
        <div className="am-grid">
          <div className="am-card">
            <div className="am-card-h"><h3>Para zerar tudo</h3></div>
            <div className="am-scroll">
              {toSettle.length === 0 && <EmptyState icon={IconCheck} title="Tudo em dia" subtitle="Ninguém deve nada a ninguém." />}
              {toSettle.map((f) => personRow(f, 'm'))}
            </div>
          </div>
          <div className="am-card">
            <div className="am-card-h"><h3>Seus grupos</h3></div>
            {groups.length === 0 && <EmptyState icon={IconUsers} title="Nenhum grupo ainda" subtitle="Crie um grupo para dividir despesas." />}
            {groups.map((g) => (
              <GroupRow key={g.id} group={g} onOpen={openGroup} />
            ))}
          </div>
        </div>
      )}

      {tab === 'pessoas' && (
        <div className="am-card">
          <div className="am-card-h"><h3>Seus amigos</h3></div>
          {people.length === 0 && <EmptyState icon={IconUser} title="Nenhum amigo por aqui" subtitle="Adicione amigos para dividir despesas." />}
          {people.map((f) => personRow(f, 'l', true))}
        </div>
      )}

      {tab === 'grupos' &&
        ((groupFilter === 'ativos' ? groups : archivedGroups).length === 0 ? (
          <div className="am-card"><EmptyState icon={IconUsers} title={groupFilter === 'ativos' ? 'Nenhum grupo ainda' : 'Nenhum grupo arquivado'} subtitle={groupFilter === 'ativos' ? 'Crie um grupo para dividir despesas.' : undefined} /></div>
        ) : (
          <div className="am-gcards">
            {(groupFilter === 'ativos' ? groups : archivedGroups).map((g) => (
              <GroupCard key={g.id} group={g} onOpen={openGroup} />
            ))}
          </div>
        ))}

      {tab === 'atividade' && <ActivityTab activity={activity} onOpenItem={openActivityItem} />}

      <PendingModal
        open={pendingOpen}
        onClose={() => setPendingOpen(false)}
        requests={requests.received}
        onAccept={handleAccept}
        onReject={handleReject}
        charges={charges}
        onDismissCharge={dismissCharge}
        confirmations={confirmations.received}
        onConfirmSettlement={(id) => answerSettlement(id, true)}
        onContestSettlement={(id) => answerSettlement(id, false)}
        onChargeAgain={(c) => {
          const f = friends.find((fr) => fr.id === c.debtor_id);
          if (f) {
            setPendingOpen(false);
            setChargeTarget(f);
          }
        }}
        empty={pendingCount === 0}
      >
        {pendingPayments.map((e) => (
          <PendingPaymentCard
            key={e.id}
            label={<>Você pagou "<strong>{e.description}</strong>" de qual conta saiu?</>}
            amount={e.total_amount}
            kind="expense"
            checkingAccounts={checkingAccounts}
            creditCardAccounts={creditCardAccounts}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
            onConfirm={(accountId, categoryId) => handleLinkPayment(e.id, accountId, categoryId)}
          />
        ))}
        {pendingReceipts.map((s) => (
          <PendingPaymentCard
            key={s.id}
            label={`${s.payer.name} te pagou — em qual conta caiu?`}
            amount={s.amount}
            kind="income"
            checkingAccounts={checkingAccounts}
            creditCardAccounts={creditCardAccounts}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
            onConfirm={(accountId, categoryId) => handleRecordReceipt(s.id, accountId, categoryId)}
          />
        ))}
      </PendingModal>

      <ChargeModal
        open={!!chargeTarget}
        onClose={() => setChargeTarget(null)}
        friend={chargeTarget}
        onDone={() => {
          setChargeTarget(null);
          load();
        }}
      />

      <AddFriendModal
        open={addFriendOpen}
        onClose={() => setAddFriendOpen(false)}
        requests={requests}
        onAccept={handleAccept}
        onReject={handleReject}
        onCancel={handleCancelRequest}
        onSent={() => {
          reloadAll();
          load();
        }}
      />

      <NewGroupModal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        friends={friends}
        onFriendsChange={reloadFriends}
        onSaved={() => {
          setGroupModalOpen(false);
          load();
        }}
      />

      <SharedExpenseModal
        open={!!expenseScope}
        onClose={() => setExpenseScope(null)}
        friendUserId={expenseScope?.friendUserId}
        friendName={expenseScope?.friendName}
        groupId={expenseScope?.groupId}
        groupMembers={expenseScope?.groupMembers}
        groups={groups}
        friends={friends}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        expenseCategories={expenseCategories}
        onSaved={() => {
          setExpenseScope(null);
          load();
          reloadAll();
        }}
      />

      <SettleModal
        open={!!settleTarget}
        onClose={() => setSettleTarget(null)}
        friend={settleTarget?.friend}
        direction={settleTarget?.direction}
        breakdown={(settleTarget?.friend?.balance_breakdown || []).filter((b) => (b.currency || 'BRL') === 'BRL')}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onSaved={() => {
          setSettleTarget(null);
          load();
          reloadAll();
        }}
      />

      <ModalBase open={settlePickerOpen} onClose={() => setSettlePickerOpen(false)} title="Acertar com quem?" scroll>
        <div className="am-plist">
          {friends.length === 0 && <div className="empty-card"><EmptyState icon={IconUser} title="Adicione um amigo primeiro" /></div>}
          {friends.map((f) => (
            <div
              className="am-prow"
              key={f.id}
              onClick={() => {
                setSettlePickerOpen(false);
                setSettleTarget({ friend: f, direction: (f.balance || 0) > 0 ? 'recebi' : 'pago' });
              }}
            >
              <span className="am-av m" style={{ background: avatarColors(f.id)[0], color: avatarColors(f.id)[1] }}>{initials(f.name)}</span>
              <div className="nm">{f.name}</div>
              <span className="am-mono">{(f.balance || 0) === 0 ? 'quite' : `${f.balance > 0 ? '+' : '−'} ${fmt(Math.abs(f.balance))}`}</span>
            </div>
          ))}
        </div>
      </ModalBase>
    </div>
  );
}
