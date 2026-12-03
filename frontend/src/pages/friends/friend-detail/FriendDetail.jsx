import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { friendsApi, groupsApi } from '../../../api/resources';
import { useFriends } from '../../../hooks/resources/useFriends';
import { useAccounts } from '../../../hooks/resources/useAccounts';
import { useCategories } from '../../../hooks/resources/useCategories';
import { checkingAccounts as filterChecking, creditCardAccounts as filterCreditCard } from '../../../utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../../utils/categories';
import { onFriendsAction } from '../../../utils/friendsActions';
import { fmt, fmtDateShort } from '../../../utils/format';
import { IconCheck } from '../../../components/icons';
import SharedExpenseModal from '../../../global/modals/friends/shared/SharedExpenseModal';
import SettleUpModal from '../../../global/modals/friends/shared/SettleUpModal';
import RegisterReceiptModal from '../../../global/modals/friends/shared/RegisterReceiptModal';
import ChargeModal from '../../../global/modals/friends/shared/ChargeModal';
import ConfirmDeleteModal from '../../../global/modals/shared/ConfirmDeleteModal';
import { avatarColors, initials, personBalances, periodLabel } from '../friendsUi';

const STEP = 50;
const PIX_TYPES = { cpf: 'CPF', phone: 'telefone', email: 'e-mail', random: 'chave aleatória' };

function myShareInExpense(expense, userId) {
  const myPart = expense.participants.find((p) => String(p.user_id) === String(userId));
  const mine = myPart ? myPart.share_amount : 0;
  return String(expense.paid_by_id) === String(userId) ? expense.total_amount - mine : -mine;
}

function monthYear(iso) {
  return new Date(iso).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

const ArrowBack = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 6l-6 6 6 6" />
  </svg>
);
const Chevron = () => (
  <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export default function FriendDetail() {
  const { friendUserId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showError, showSuccess } = useToast();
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
  const friend = friends.find((f) => f.id === friendUserId);

  const [tab, setTab] = useState('hist');
  const [limit, setLimit] = useState(STEP);
  const [history, setHistory] = useState([]);
  const [balance, setBalance] = useState({ total: 0, breakdown: [], balances: {} });
  const [groups, setGroups] = useState([]);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [chargeOpen, setChargeOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);

  const load = useCallback(async () => {
    if (!friendUserId) return;
    try {
      const [histRes, balRes, groupsRes] = await Promise.all([
        friendsApi.history(friendUserId),
        friendsApi.balance(friendUserId),
        groupsApi.list(),
      ]);
      setHistory(histRes.history);
      setBalance(balRes);
      setGroups(groupsRes.groups);
    } catch (err) {
      showError(err.message || 'Não foi possível carregar o histórico com esse amigo.');
    }
  }, [friendUserId, showError]);

  useEffect(() => {
    load();
  }, [load]);

  const breakdownBrl = useMemo(() => (balance.breakdown || []).filter((b) => (b.currency || 'BRL') === 'BRL'), [balance]);
  const total = balance.total || 0;

  function openNewExpense() {
    setEditingExpense(null);
    setExpenseOpen(true);
  }

  function startSettle() {
    if (total < 0) setSettleOpen(true);
    else if (total > 0) setReceiptOpen(true);
    else showError('Não há saldo em reais para acertar com essa pessoa.');
  }

  useEffect(
    () =>
      onFriendsAction((action) => {
        if (action === 'expense') openNewExpense();
        else if (action === 'settle') startSettle();
        else if (action === 'charge' && total > 0) setChargeOpen(true);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [total]
  );

  const currencyOf = useMemo(() => {
    const map = new Map(groups.map((g) => [g.id, g.currency]));
    return (groupId) => (groupId ? map.get(groupId) || 'BRL' : 'BRL');
  }, [groups]);

  const rows = useMemo(
    () =>
      history.map((item) => {
        const d = item.data;
        const cur = currencyOf(d.group_id);
        if (item.type === 'settlement') {
          const iPaid = String(d.payer_id) === String(user?.id);
          return {
            key: `s-${d.id}`,
            date: d.date,
            acerto: true,
            title: 'Acerto de contas',
            line: `${iPaid ? `Você pagou ${d.receiver.name}` : `${d.payer.name} pagou você`} · ${d.group_name || 'Avulsa'}`,
            value: fmt(d.amount, cur),
            color: iPaid ? 'var(--ink-faint)' : 'var(--teal)',
            label: iPaid ? 'você quitou' : 'você recebeu',
          };
        }
        const ef = myShareInExpense(d, user?.id);
        const first = (friend?.name || '').split(' ')[0];
        return {
          key: `e-${d.id}`,
          date: d.date,
          expense: d,
          icon: d.group_icon || '🧾',
          iconBg: d.group_color_hex ? `${d.group_color_hex}22` : 'var(--bg)',
          title: d.description,
          line: `${d.paid_by_id === user?.id ? 'Você' : d.paid_by.name} pagou ${fmt(d.total_amount, cur)} · ${d.group_name || 'Avulsa'}`,
          value: ef === 0 ? '—' : fmt(Math.abs(ef), cur),
          color: ef > 0 ? 'var(--teal)' : ef < 0 ? 'var(--brick)' : 'var(--ink-faint)',
          label: ef > 0 ? `${first} te deve` : ef < 0 ? 'você deve' : '',
        };
      }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [history, user, friend, currencyOf]
  );

  const commonGroups = useMemo(
    () =>
      groups
        .filter((g) => !g.archived && g.members.some((m) => m.user_id === friendUserId))
        .map((g) => ({ ...g, theirBalance: (balance.breakdown || []).find((b) => b.group_id === g.id)?.amount || 0 })),
    [groups, friendUserId, balance]
  );

  if (!friend) {
    return (
      <div className="screen">
        <div className="empty-hint">Amigo não encontrado.</div>
      </div>
    );
  }

  const [bg, fg] = avatarColors(friend.id);
  const first = friend.name.split(' ')[0];
  const balances = personBalances({ balances: balance.balances });
  const standalone = (balance.breakdown || []).find((b) => !b.group_id)?.amount || 0;
  const standaloneCount = history.filter((i) => i.type === 'expense' && !i.data.group_id).length;
  const shown = rows.slice(0, limit);

  async function toggleAutoRemind() {
    try {
      await friendsApi.setPrefs(friendUserId, { auto_remind: !friend.auto_remind });
      await reloadFriends();
    } catch (err) {
      showError(err.message || 'Não foi possível alterar o lembrete.');
    }
  }

  async function handleRemove() {
    await friendsApi.removeFriend(friendUserId);
    showSuccess('Amigo removido.');
    await reloadFriends();
    navigate('/amigos?aba=pessoas');
  }

  const tabs = [
    ['hist', 'Histórico', rows.length],
    ['saldos', 'Saldos', 0],
    ['perfil', 'Perfil', 0],
  ];

  return (
    <div className="screen">
      <button type="button" className="am-back" onClick={() => navigate('/amigos?aba=pessoas')}>
        <ArrowBack /> Amigos
      </button>

      <div className="am-hero">
        <div className="am-hero-l">
          <span className="am-av" style={{ width: 56, height: 56, fontSize: 19, background: bg, color: fg }}>
            {initials(friend.name)}
          </span>
          <div style={{ minWidth: 0 }}>
            <h1>{friend.name}</h1>
            <p>
              {friend.email || 'sem e-mail cadastrado'}
              {friend.is_placeholder && <span className="am-tag o" style={{ marginLeft: 6 }}>sem conta no app</span>}
            </p>
          </div>
        </div>
        <div className="am-hero-r">
          <div className="am-lbl">Saldo com {first}</div>
          {balances.length === 0 && (
            <>
              <div className="big" style={{ color: 'var(--ink-faint)' }}>Quite</div>
              <div className="am-mini" style={{ marginTop: 2 }}>nada pendente entre vocês</div>
            </>
          )}
          {balances.map((b) => (
            <div key={b.currency}>
              <div className="big" style={{ color: b.amount > 0 ? 'var(--teal)' : 'var(--brick)' }}>
                {fmt(Math.abs(b.amount), b.currency)}
              </div>
              <div className="am-mini" style={{ marginTop: 2 }}>{b.amount > 0 ? `${first} te deve` : 'você deve'}</div>
            </div>
          ))}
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

      {tab === 'hist' && (
        <div className="am-card">
          {rows.length === 0 && <div className="am-empty">Nada por aqui ainda.</div>}
          {shown.map((r, i) => (
            <div key={r.key}>
              {(i === 0 || shown[i - 1].date !== r.date) && <div className="am-feed-d">{fmtDateShort(r.date)}</div>}
              <div className={`am-row${r.expense ? '' : ' static'}`} onClick={() => r.expense && (setEditingExpense(r.expense), setExpenseOpen(true))}>
                {r.acerto ? (
                  <span className="am-ic ac"><IconCheck /></span>
                ) : (
                  <span className="am-ic" style={{ background: r.iconBg }}>{r.icon}</span>
                )}
                <div className="tx">
                  <div className="t1">{r.title}</div>
                  <div className="t2">{r.line}</div>
                </div>
                <div className="vl">
                  <div className="v1" style={{ color: r.color }}>{r.value}</div>
                  <div className="v2">{r.label}</div>
                </div>
              </div>
            </div>
          ))}
          {rows.length > limit && (
            <div className="am-more">
              <span className="am-mini">Mostrando {shown.length} de {rows.length}</span>
              <button type="button" className="am-btn" onClick={() => setLimit(limit + STEP)}>Ver mais</button>
            </div>
          )}
        </div>
      )}

      {tab === 'saldos' && (
        <div className="am-gcards">
          {standalone !== 0 || standaloneCount > 0 ? (
            <div className="am-g" style={{ cursor: 'default' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="am-g-ic" style={{ background: 'var(--bg)', color: 'var(--ink-soft)' }}>👤</span>
                <span className="am-tag">sem grupo</span>
              </div>
              <h4>Avulso</h4>
              <div className="am-mini">só vocês dois · BRL · {standaloneCount} {standaloneCount === 1 ? 'despesa' : 'despesas'}</div>
              <div className="st">
                <span className="am-mini">{standalone > 0 ? `${first} te deve` : standalone < 0 ? 'você deve' : 'quite'}</span>
                <span className="am-mono" style={{ fontSize: 16, fontWeight: 600, color: standalone > 0 ? 'var(--teal)' : standalone < 0 ? 'var(--brick)' : 'var(--ink-faint)' }}>
                  {standalone === 0 ? 'Quite' : fmt(Math.abs(standalone))}
                </span>
              </div>
            </div>
          ) : null}
          {commonGroups.map((g) => (
            <button type="button" className="am-g" key={g.id} onClick={() => navigate(`/amigos/grupos/${g.id}`)}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <span className="am-g-ic" style={{ background: `${g.color_hex}22`, color: g.color_hex }}>{g.icon}</span>
                <span className={`am-tag${g.simplify_debts ? ' v' : ''}`}>{g.simplify_debts ? 'dívidas simplificadas' : 'dívidas originais'}</span>
              </div>
              <h4>{g.name}</h4>
              <div className="am-mini">{periodLabel(g.period_start, g.period_end)} · {g.currency} · {g.expense_count} {g.expense_count === 1 ? 'despesa' : 'despesas'}</div>
              <div className="st">
                <span className="am-mini">{g.theirBalance > 0 ? `${first} te deve` : g.theirBalance < 0 ? 'você deve' : 'quite'}</span>
                <span className="am-mono" style={{ fontSize: 16, fontWeight: 600, color: g.theirBalance > 0 ? 'var(--teal)' : g.theirBalance < 0 ? 'var(--brick)' : 'var(--ink-faint)' }}>
                  {g.theirBalance === 0 ? 'Quite' : fmt(Math.abs(g.theirBalance), g.currency)}
                </span>
              </div>
            </button>
          ))}
          {standalone === 0 && standaloneCount === 0 && commonGroups.length === 0 && (
            <div className="am-card" style={{ gridColumn: '1 / -1' }}><div className="am-empty">Nenhum saldo em comum.</div></div>
          )}
        </div>
      )}

      {tab === 'perfil' && (
        <div className="am-two" style={{ gridTemplateColumns: '1.2fr 1fr' }}>
          <div className="am-card">
            <div className="am-card-h"><h3>Contato</h3></div>
            <div className="am-row static">
              <div className="tx"><div className="t1">E-mail</div><div className="t2">{friend.email || 'sem e-mail cadastrado'}</div></div>
            </div>
            <div className="am-row static">
              <div className="tx">
                <div className="t1">Chave Pix</div>
                <div className="t2 am-mono">{friend.pix_key ? `${PIX_TYPES[friend.pix_key_type] || 'chave'}: ${friend.pix_key}` : 'não informada'}</div>
              </div>
            </div>
            {!friend.is_placeholder && (
              <div className="am-row static">
                <div className="tx"><div className="t1">Amigos desde</div><div className="t2">{monthYear(friend.friends_since)}</div></div>
              </div>
            )}
          </div>
          <div className="am-card">
            <div className="am-card-h"><h3>Opções</h3></div>
            <div className={`am-row${total > 0 ? '' : ' off'}`} onClick={() => total > 0 && setChargeOpen(true)}>
              <div className="tx">
                <div className="t1">Cobrar {first}</div>
                <div className="t2">
                  {total > 0 ? `envia uma cobrança de ${fmt(total)} pelo canal que você escolher` : total < 0 ? 'só dá para cobrar quem te deve; hoje é você quem deve' : 'sem saldo em aberto para cobrar'}
                </div>
              </div>
              <Chevron />
            </div>
            <div className="am-row static">
              <div className="tx">
                <div className="t1">Lembrete automático</div>
                <div className="t2">cobra a cada 7 dias enquanto houver saldo em aberto</div>
              </div>
              <button type="button" role="switch" aria-checked={!!friend.auto_remind} aria-label="Lembrete automático" className={`am-sw${friend.auto_remind ? ' on' : ''}`} onClick={toggleAutoRemind} />
            </div>
            <div className="am-row" onClick={() => setRemoveOpen(true)}>
              <div className="tx">
                <div className="t1" style={{ color: 'var(--brick)' }}>Remover amigo</div>
                <div className="t2">o histórico entre vocês continua nos grupos em comum</div>
              </div>
              <Chevron />
            </div>
          </div>
        </div>
      )}

      <SharedExpenseModal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        expense={editingExpense}
        friendUserId={friendUserId}
        friendName={friend.name}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        expenseCategories={expenseCategories}
        onSaved={() => {
          setExpenseOpen(false);
          load();
          reloadAll();
        }}
        onDeleted={() => {
          setExpenseOpen(false);
          load();
          reloadAll();
        }}
      />

      <SettleUpModal
        open={settleOpen}
        onClose={() => setSettleOpen(false)}
        friendUserId={friendUserId}
        counterpartyName={friend.name}
        suggestedAmount={total}
        breakdown={breakdownBrl}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        expenseCategories={expenseCategories}
        onSaved={() => {
          setSettleOpen(false);
          load();
          reloadAll();
        }}
      />

      <RegisterReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        friendUserId={friendUserId}
        counterpartyName={friend.name}
        suggestedAmount={total}
        breakdown={breakdownBrl}
        checkingAccounts={checkingAccounts}
        incomeCategories={incomeCategories}
        onSaved={() => {
          setReceiptOpen(false);
          load();
          reloadAll();
        }}
      />

      <ChargeModal
        open={chargeOpen}
        onClose={() => setChargeOpen(false)}
        friend={{ ...friend, balance: total, balance_breakdown: balance.breakdown }}
        onDone={() => setChargeOpen(false)}
      />

      <ConfirmDeleteModal
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        onConfirm={handleRemove}
        title="Remover amigo"
        message={`Remover ${friend.name} dos seus amigos? O histórico entre vocês continua nos grupos em comum.`}
        confirmLabel="Remover"
        confirmingLabel="Removendo..."
      />
    </div>
  );
}
