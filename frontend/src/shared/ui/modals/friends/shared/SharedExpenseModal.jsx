// Modal para criar ou editar uma despesa dividida entre amigos.
// Usado por:
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../../auth/AuthContext';
import { sharedExpensesApi } from '../../../../../api/resources';
import { useToast } from '../../../toast/ToastContext';
import { SHARED_CATEGORIES } from '../../../../utils/friends/sharedCategories';
import { fmt } from '../../../../utils/format';
import { currencySymbol, maskToNumber, numberToMasked } from '../../../../utils/currency';
import { computeSplit } from '../../../../utils/friends/splitModes';
import { splitEqualPreview } from '../../../../utils/friends/split';
import { IconTrash } from '../../../../components/icons/index';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';
import ModalBase from '../../ModalBase';
import ConfirmDeleteModal from '../../shared/ConfirmDeleteModal';
import CurrencyInput from '../../../../components/forms/CurrencyInput';
import { localIsoDate } from '../../../../utils/date';
import Dropdown from '../../../dropdown/Dropdown';

const MODES = [
  ['equal', 'Igual'],
  ['shares', 'Cotas'],
  ['percent', '%'],
  ['value', 'Valores'],
  ['adjust', 'Ajustes'],
  ['items', 'Itens'],
];

const HELP = {
  equal: 'O valor é dividido por igual entre quem está marcado.',
  shares: 'Cada pessoa tem cotas: quem consumiu mais (ou levou mais gente) fica com mais cotas.',
  percent: 'Defina a porcentagem de cada um. A soma precisa dar 100%.',
  value: 'Informe o valor exato de cada um. Só salva quando a soma bate com o total, ao centavo.',
  adjust: 'Divide por igual e depois soma ou tira um valor de quem pediu algo a mais (ou a menos).',
  items: 'Cada item é dividido só entre quem consumiu. Taxa de serviço e gorjeta entram proporcionais ao que cada um consumiu.',
};

const toPerson = (m) => (m.user ? m.user : { id: m.user_id, name: m.name });
const toCents = (v) => Math.round((Number(v) || 0) * 100);
const Check = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

function Stepper({ text, onMinus, onPlus }) {
  return (
    <div className="am-stp">
      <button type="button" onClick={onMinus}>−</button>
      <span>{text}</span>
      <button type="button" onClick={onPlus}>+</button>
    </div>
  );
}

function Toggle({ title, sub, on, onChange, disabled }) {
  return (
    <div className="am-tgl">
      <div className="t">
        {title}
        <small>{sub}</small>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} disabled={disabled} className={`am-sw${on ? ' on' : ''}`} onClick={() => onChange(!on)} />
    </div>
  );
}

/**
 * Nova despesa dividida / edicao. O "com quem" (uma pessoa ou um grupo) mora
 * dentro do proprio modal: aberto de um grupo ou de um amigo ele ja vem
 * preenchido; aberto da visao geral o usuario escolhe. Tudo e calculado em
 * centavos (utils/splitModes) e enviado ao servidor como igual, % ou valores.
 */
export default function SharedExpenseModal({
  open,
  onClose,
  onSaved,
  onDeleted,
  expense,
  groupId,
  groupMembers,
  friendUserId,
  friendName,
  groups = [],
  friends = [],
  checkingAccounts = [],
  creditCardAccounts = [],
  expenseCategories = [],
  currency: currencyProp = 'BRL',
}) {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const isEditing = !!expense;
  const myId = user?.id;

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(localIsoDate());
  const [category, setCategory] = useState('Outros');
  const [scope, setScope] = useState(null); // { type: 'friend'|'group', id }
  const [off, setOff] = useState({}); // quem foi desmarcado
  const [onlyIds, setOnlyIds] = useState(null); // edicao: quem tinha parte na despesa
  const [mode, setMode] = useState('equal');
  const [shares, setShares] = useState({});
  const [percent, setPercent] = useState(null);
  const [values, setValues] = useState(null);
  const [adjust, setAdjust] = useState({});
  const [items, setItems] = useState([{ name: '', value: '', ids: null }]);
  const [payerId, setPayerId] = useState(myId);
  const [multi, setMulti] = useState(false);
  const [payerAmounts, setPayerAmounts] = useState({});
  const [link, setLink] = useState(true);
  const [accountId, setAccountId] = useState('');
  const [payerCategoryId, setPayerCategoryId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const fixedGroup = !!groupId;
  const fixedFriend = !!friendUserId && !groupId;

  // ---------- escopo ----------
  const scopeGroup = scope?.type === 'group' ? groups.find((g) => g.id === scope.id) : null;
  const currency = scopeGroup?.currency || (fixedGroup ? currencyProp : 'BRL');
  const me = useMemo(() => ({ id: myId, name: user?.name || 'Você' }), [myId, user]);

  const people = useMemo(() => {
    if (!scope) return [];
    if (scope.type === 'group') {
      if (fixedGroup && groupMembers) return groupMembers.map(toPerson);
      return (scopeGroup?.members || []).map(toPerson);
    }
    const other = friends.find((f) => f.id === scope.id) || { id: scope.id, name: friendName || 'Amigo' };
    return [me, other];
  }, [scope, fixedGroup, groupMembers, scopeGroup, friends, friendName, me]);

  const ids = useMemo(() => people.map((p) => p.id), [people]);
  const active = ids.filter((id) => !off[id]);
  const nameOf = (id) => (id === myId ? 'Você' : (people.find((p) => p.id === id)?.name || '').split(' ')[0]);

  // opcoes de "Com quem" quando o amigo e' fixo (avulsa + grupos em comum)
  const friendRef = fixedFriend ? friends.find((f) => f.id === friendUserId) || { id: friendUserId, name: friendName } : null;
  const commonGroups = useMemo(
    () =>
      fixedFriend
        ? groups.filter((g) => !g.archived && (g.members || []).some((m) => m.user_id === friendUserId))
        : [],
    [fixedFriend, groups, friendUserId]
  );

  useEffect(() => {
    if (!open) return;
    setError('');
    setOff({});
    setShares({});
    setPercent(null);
    setValues(null);
    setAdjust({});
    setItems([{ name: '', value: '', ids: null }]);
    setMulti(false);
    setPayerAmounts({});
    if (isEditing) {
      setDescription(expense.description);
      setAmount(numberToMasked(expense.total_amount));
      setDate(expense.date);
      setCategory(expense.category || 'Outros');
      setNotes(expense.notes || '');
      setScope(
        expense.group_id
          ? { type: 'group', id: expense.group_id }
          : { type: 'friend', id: [expense.friend_user_low_id, expense.friend_user_high_id].find((x) => x !== myId) }
      );
      setMode(expense.split_mode === 'equal' ? 'equal' : 'value');
      setOnlyIds(expense.participants.map((p) => p.user_id));
      setValues(Object.fromEntries(expense.participants.map((p) => [p.user_id, toCents(p.share_amount)])));
      if ((expense.payers || []).length > 1) {
        setMulti(true);
        setPayerAmounts(Object.fromEntries(expense.payers.map((p) => [p.user_id, toCents(p.amount)])));
      }
      setPayerId(expense.paid_by_id);
      setLink(false);
    } else {
      setOnlyIds(null);
      setDescription('');
      setAmount('');
      setDate(localIsoDate());
      setCategory('Outros');
      setNotes('');
      setMode('equal');
      setPayerId(myId);
      setLink((checkingAccounts?.length || 0) + (creditCardAccounts?.length || 0) > 0);
      setAccountId(checkingAccounts?.[0]?.id || creditCardAccounts?.[0]?.id || '');
      setPayerCategoryId('');
      setScope(groupId ? { type: 'group', id: groupId } : friendUserId ? { type: 'friend', id: friendUserId } : null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isEditing, expense, groupId, friendUserId]);

  // Edicao: depois que os candidatos existem, desmarca quem nao tinha parte.
  useEffect(() => {
    if (!open || !onlyIds || ids.length === 0) return;
    setOff(Object.fromEntries(ids.filter((id) => !onlyIds.includes(id)).map((id) => [id, true])));
    setOnlyIds(null);
  }, [open, onlyIds, ids]);

  // Trocou o escopo: zera o que depende das pessoas.
  function pickScope(next) {
    setScope(next);
    setOff({});
    setShares({});
    setPercent(null);
    setValues(null);
    setAdjust({});
    setPayerId(myId);
    setMulti(false);
    setPayerAmounts({});
    setItems((cur) => cur.map((it) => ({ ...it, ids: null })));
  }

  const total = toCents(maskToNumber(amount));

  // ---------- divisao ----------
  const pctDefault = useMemo(() => {
    const n = active.length || 1;
    const base = Math.floor(100 / n);
    return Object.fromEntries(active.map((id, i) => [id, base + (i === 0 ? 100 - base * n : 0)]));
  }, [active]);
  const pct = percent || pctDefault;
  const equalBase = useMemo(() => {
    const e = splitEqualPreview(total / 100, active);
    return Object.fromEntries(active.map((id) => [id, toCents(e[id])]));
  }, [total, active]);
  const vals = values || equalBase;
  const itemList = items.map((it) => ({ name: it.name, cents: toCents(maskToNumber(it.value)), ids: it.ids || active }));

  const result = useMemo(
    () => computeSplit(mode, total, active, { shares, percent: pct, values: vals, adjust, items: itemList }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, total, active, shares, pct, vals, adjust, items]
  );
  const parts = result.parts;
  const sumParts = parts ? Object.values(parts).reduce((s, v) => s + v, 0) : 0;
  const splitOk = !!parts && sumParts === total && total > 0;

  // ---------- quem pagou ----------
  const paidMap = useMemo(() => {
    if (!multi) return { [payerId]: total };
    return Object.fromEntries(Object.entries(payerAmounts).filter(([, v]) => v > 0));
  }, [multi, payerId, payerAmounts, total]);
  const paidSum = Object.values(paidMap).reduce((s, v) => s + v, 0);
  const payersOk = !multi || (paidSum === total && Object.keys(paidMap).length >= 2);
  const myPaid = paidMap[myId] || 0;
  const myPart = parts?.[myId] || 0;

  if (!open) return null;

  const accounts = [...checkingAccounts, ...creditCardAccounts];
  const canLink = !isEditing && myPaid > 0 && accounts.length > 0;
  // So quem criou ou quem pagou altera; depois de lancada no banco de outra pessoa, valor e data ficam com ela.
  const canChange = !isEditing || [expense.created_by, expense.paid_by_id].includes(myId);
  const moneyLocked = isEditing && !!expense.transaction_id && expense.paid_by_id !== myId;
  const canSave = canChange && !!scope && description.trim() && (moneyLocked || (splitOk && payersOk)) && !submitting;

  async function handleDelete() {
    await sharedExpensesApi.remove(expense.id);
    showSuccess('Despesa excluída com sucesso.');
    setDeleteOpen(false);
    onDeleted?.();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!canSave) return;

    let participants;
    let splitMode;
    if (mode === 'equal') {
      splitMode = 'equal';
      participants = active.map((id) => ({ user_id: id }));
    } else if (mode === 'percent') {
      splitMode = 'percentage';
      participants = active.map((id) => ({ user_id: id, percentage: pct[id] || 0 })).filter((p) => p.percentage > 0);
    } else {
      splitMode = 'value';
      participants = active.map((id) => ({ user_id: id, value: (parts[id] || 0) / 100 })).filter((p) => p.value > 0);
    }

    const payerList = Object.entries(paidMap).map(([user_id, v]) => ({ user_id, amount: v / 100 }));
    const payload = {
      description: description.trim(),
      total_amount: total / 100,
      date,
      category,
      notes: notes.trim() || null,
      paid_by_id: multi ? undefined : payerId,
      payers: payerList,
      split_mode: splitMode,
      participants,
      ...(scope.type === 'group' ? { group_id: scope.id } : { friend_user_id: scope.id }),
    };
    if (canLink && link && accountId) {
      payload.payer_account_id = accountId;
      if (payerCategoryId) payload.payer_category_id = payerCategoryId;
    }

    setSubmitting(true);
    try {
      if (isEditing) {
        const { group_id: _g, friend_user_id: _f, paid_by_id: _p, ...rest } = payload;
        const { description: d, category: c, notes: n } = payload;
        await sharedExpensesApi.update(expense.id, moneyLocked ? { description: d, category: c, notes: n } : rest);
        showSuccess('Despesa atualizada com sucesso.');
      } else {
        await sharedExpensesApi.create(payload);
        showSuccess('Despesa criada com sucesso.');
      }
      onSaved?.();
    } catch (err) {
      const message = err.message || 'Não foi possível salvar a despesa.';
      setError(message);
      showError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const money = (cents) => fmt(cents / 100, currency);
  const setPct = (id, delta) => setPercent({ ...pct, [id]: Math.max(0, Math.min(100, (pct[id] || 0) + delta)) });

  // mensagens de conferencia
  let chkMsg = 'Divisão confere com o total';
  let chkVal = money(sumParts);
  if (!splitOk) {
    chkVal = '';
    if (total <= 0) chkMsg = 'Informe o valor da despesa';
    else if (result.error === 'vazio') chkMsg = 'Marque pelo menos uma pessoa';
    else if (result.error === 'pct') {
      chkMsg = result.diff > 0 ? `Faltam ${result.diff}% para fechar 100%` : `Passou ${-result.diff}% de 100%`;
      chkVal = `${100 - result.diff}%`;
    } else if (result.error === 'val') {
      chkMsg = result.diff > 0 ? 'Falta distribuir' : 'Passou do total em';
      chkVal = money(Math.abs(result.diff));
    } else if (result.error === 'item') chkMsg = result.diff < 0 ? 'Os itens passam do total' : 'Tem item sem valor ou sem ninguém marcado';
    else if (result.error === 'ajuste') chkMsg = 'Os ajustes passam do total';
    else chkMsg = 'Não foi possível dividir';
  }

  let summary = 'Ajuste a divisão para ver quanto fica para cada um.';
  if (splitOk && payersOk) {
    const bal = myPaid - myPart;
    summary =
      bal > 0
        ? `Você adianta ${money(myPaid)}, sua parte é ${money(myPart)} e os outros te devem ${money(bal)}.`
        : bal < 0
          ? `Sua parte é ${money(myPart)} e você deve ${money(-bal)} a quem pagou.`
          : `Sua parte é ${money(myPart)} e você já pagou tudo o que lhe cabe.`;
  }

  const personRow = (p) => {
    const [bg, fg] = avatarColors(p.id);
    const on = !off[p.id];
    const part = on && parts ? parts[p.id] : undefined;
    let ctrl = null;
    if (on && mode === 'shares') {
      const n = shares[p.id] || 1;
      ctrl = <Stepper text={`${n} ${n === 1 ? 'cota' : 'cotas'}`} onMinus={() => setShares({ ...shares, [p.id]: Math.max(1, n - 1) })} onPlus={() => setShares({ ...shares, [p.id]: Math.min(9, n + 1) })} />;
    }
    if (on && mode === 'percent') ctrl = <Stepper text={`${pct[p.id] || 0}%`} onMinus={() => setPct(p.id, -5)} onPlus={() => setPct(p.id, 5)} />;
    if (on && mode === 'value') {
      ctrl = (
        <div className="am-stp">
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Valor de ${nameOf(p.id)}`}
            value={numberToMasked((vals[p.id] || 0) / 100)}
            onChange={(e) => setValues({ ...vals, [p.id]: toCents(maskToNumber(e.target.value)) })}
          />
        </div>
      );
    }
    if (on && mode === 'adjust') {
      const a = adjust[p.id] || 0;
      ctrl = <Stepper text={`${a >= 0 ? '+ ' : '− '}${money(Math.abs(a))}`} onMinus={() => setAdjust({ ...adjust, [p.id]: a - 500 })} onPlus={() => setAdjust({ ...adjust, [p.id]: a + 500 })} />;
    }
    let sub = '';
    if (on && mode === 'items' && parts) {
      sub = itemList.filter((it) => it.cents > 0 && it.ids.includes(p.id)).map((it) => it.name.split(' ')[0] || 'item').join(' + ');
    }
    if (on && parts && !sub) {
      const paid = paidMap[p.id] || 0;
      if (paid) sub = `adiantou ${money(paid)}`;
      else if (part) sub = '';
    }
    return (
      <div className={`am-prow${on ? '' : ' off'}`} key={p.id} onClick={() => setOff({ ...off, [p.id]: on })} style={{ cursor: 'pointer' }}>
        <span className={`am-ck${on ? ' on' : ''}`}>{on && <Check />}</span>
        <span className="am-av m" style={{ background: bg, color: fg }}>{initials(p.name)}</span>
        <div className="nm">
          {p.id === myId ? 'Você' : p.name}
          {sub && <small>{sub}</small>}
        </div>
        <span onClick={(e) => e.stopPropagation()}>{ctrl}</span>
        <div className="am-pamt" style={{ color: part !== undefined ? 'var(--ink)' : 'var(--ink-soft)' }}>
          {mode === 'items' || part !== undefined ? (part !== undefined ? money(part) : '—') : on ? '—' : 'fora'}
        </div>
      </div>
    );
  };

  const itemsTotal = itemList.reduce((s, it) => s + it.cents, 0);

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar despesa' : 'Nova despesa'}
      size="lg"
      scroll
      onSubmit={handleSubmit}
      headActions={
        isEditing && canChange && (
          <button type="button" className="modal-delete-trigger" title="Excluir" onClick={() => setDeleteOpen(true)}>
            <IconTrash />
          </button>
        )
      }
      footer={
        <>
          <div className="btn btn-ghost" onClick={onClose}>Cancelar</div>
          <button className="btn btn-primary" type="submit" disabled={!canSave}>
            {submitting ? 'Salvando...' : isEditing ? 'Salvar alterações' : 'Salvar despesa'}
          </button>
        </>
      }
      outside={
        isEditing && (
          <ConfirmDeleteModal
            open={deleteOpen}
            onClose={() => setDeleteOpen(false)}
            onConfirm={handleDelete}
            title="Excluir despesa"
            message={
              moneyLocked
                ? "Tem certeza que deseja excluir esta despesa? O lançamento no banco de quem pagou continua lá. Esta ação não pode ser desfeita."
                : "Tem certeza que deseja excluir esta despesa? Se houver transação vinculada, ela também será removida. Esta ação não pode ser desfeita."
            }
          />
        )
      }
    >
      {isEditing && (!canChange || moneyLocked) && (
        <div className="am-note" style={{ marginBottom: 14 }}>
          {!canChange
            ? "Só quem criou ou quem pagou pode alterar esta despesa."
            : "Já está lançada no banco de quem pagou: aqui você muda descrição, categoria e observação; valor, data e divisão só essa pessoa."}
        </div>
      )}
      <div className="am-grid2">
        <div className="field">
          <label>Descrição</label>
          <input type="text" placeholder="Ex.: Jantar, Airbnb, Uber..." value={description} onChange={(e) => setDescription(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Valor</label>
          <CurrencyInput value={amount} onChange={setAmount} placeholder={`${currencySymbol(currency)} 0,00`} />
        </div>
      </div>

      <div className="am-grid2 even">
        <div className="field">
          <label>Data</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label>Moeda</label>
          <input type="text" value={currency} readOnly title="A moeda segue o grupo; despesas avulsas são em BRL" />
        </div>
      </div>

      <div className="field">
        <label>Categoria</label>
        <div className="am-chips">
          {SHARED_CATEGORIES.map((c) => (
            <button type="button" key={c} className={`am-chip${category === c ? ' on' : ''}`} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>

      {!fixedGroup && !isEditing && (
        <div className="field">
          <label>Com quem</label>
          {fixedFriend ? (
            <div className="am-opts">
              {[{ type: 'friend', id: friendUserId, label: `Avulsa com ${(friendRef?.name || '').split(' ')[0]}`, sub: 'só vocês dois, fora de qualquer grupo' }]
                .concat(commonGroups.map((g) => ({ type: 'group', id: g.id, label: g.name, sub: `grupo em comum · ${g.member_count || (g.members || []).length} pessoas` })))
                .map((o) => (
                  <button type="button" key={`${o.type}${o.id}`} className={`am-opt${scope?.type === o.type && scope.id === o.id ? ' on' : ''}`} onClick={() => pickScope({ type: o.type, id: o.id })}>
                    <span className="rd" />
                    <span className="tx">{o.label}<small>{o.sub}</small></span>
                  </button>
                ))}
            </div>
          ) : (
            <Dropdown
              value={scope ? `${scope.type}:${scope.id}` : ''}
              onChange={(e) => {
                const type = e.target.value.split(':')[0];
                if (type) pickScope({ type, id: e.target.value.slice(type.length + 1) });
              }}
            >
              <option value="">Escolha uma pessoa ou um grupo...</option>
              {friends.length > 0 && (
                <optgroup label="Pessoas (despesa avulsa)">
                  {friends.map((f) => (
                    <option key={f.id} value={`friend:${f.id}`}>{f.name}</option>
                  ))}
                </optgroup>
              )}
              {groups.filter((g) => !g.archived).length > 0 && (
                <optgroup label="Grupos">
                  {groups.filter((g) => !g.archived).map((g) => (
                    <option key={g.id} value={`group:${g.id}`}>{g.name}</option>
                  ))}
                </optgroup>
              )}
            </Dropdown>
          )}
        </div>
      )}

      {scope && people.length > 0 && (
        <>
          <div className="am-sec">Quem pagou</div>
          <div className="am-chips">
            {people.map((p) => (
              <button type="button" key={p.id} className={`am-chip${!multi && payerId === p.id ? ' on' : ''}`} onClick={() => { setMulti(false); setPayerId(p.id); }}>
                {nameOf(p.id)}
              </button>
            ))}
            <button type="button" className={`am-chip${multi ? ' on' : ''}`} onClick={() => setMulti(!multi)}>
              Mais de um pagador
            </button>
          </div>
          {multi && (
            <div style={{ marginTop: 10 }}>
              {people.map((p) => (
                <div className="am-prow" key={p.id} style={{ cursor: 'default' }}>
                  <span className="am-av m" style={{ background: avatarColors(p.id)[0], color: avatarColors(p.id)[1] }}>{initials(p.name)}</span>
                  <div className="nm">{nameOf(p.id)}</div>
                  <div className="am-stp">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Quanto ${nameOf(p.id)} pagou`}
                      placeholder="0,00"
                      value={payerAmounts[p.id] ? numberToMasked(payerAmounts[p.id] / 100) : ''}
                      onChange={(e) => setPayerAmounts({ ...payerAmounts, [p.id]: toCents(maskToNumber(e.target.value)) })}
                    />
                  </div>
                </div>
              ))}
              <div className={`am-chk ${payersOk ? 'ok' : 'er'}`}>
                <span>{payersOk ? 'Total pago confere' : paidSum > total ? 'Passou do total em' : 'Falta pagar'}</span>
                <b>{payersOk ? money(paidSum) : money(Math.abs(total - paidSum))}</b>
              </div>
            </div>
          )}

          <div className="am-sec" style={{ marginTop: 16 }}>Como dividir</div>
          <div className="am-seg2">
            {MODES.map(([k, label]) => (
              <button type="button" key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{label}</button>
            ))}
          </div>
          <p className="am-hint" style={{ margin: '8px 0 4px' }}>{HELP[mode]}</p>

          {mode === 'items' && (
            <div style={{ marginTop: 6 }}>
              {items.map((it, k) => (
                <div className="am-item" key={k}>
                  <div className="am-item-h">
                    <input type="text" placeholder="Item (ex.: Pratos principais)" value={it.name} onChange={(e) => setItems(items.map((x, i) => (i === k ? { ...x, name: e.target.value } : x)))} />
                    <div className="v">
                      <CurrencyInput value={it.value} onChange={(v) => setItems(items.map((x, i) => (i === k ? { ...x, value: v } : x)))} placeholder={`${currencySymbol(currency)} 0,00`} />
                    </div>
                    {items.length > 1 && (
                      <button type="button" className="am-lnk" onClick={() => setItems(items.filter((_, i) => i !== k))}>remover</button>
                    )}
                  </div>
                  <div className="am-chips">
                    {people.map((p) => {
                      const sel = (it.ids || active).includes(p.id);
                      return (
                        <button
                          type="button"
                          key={p.id}
                          className={`am-chip s${sel ? ' on' : ''}`}
                          onClick={() => {
                            const cur = it.ids || active;
                            const next = cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id];
                            setItems(items.map((x, i) => (i === k ? { ...x, ids: next } : x)));
                          }}
                        >
                          {nameOf(p.id)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button type="button" className="am-lnk" onClick={() => setItems([...items, { name: '', value: '', ids: null }])}>+ Adicionar item</button>
              <div className="am-item" style={{ background: 'var(--bg, #f6f8f5)', marginTop: 8 }}>
                <div className="am-item-h" style={{ margin: 0, justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 13 }}>Taxa de serviço (dividida proporcionalmente)</span>
                  <b className="am-mono">{money(Math.max(total - itemsTotal, 0))}</b>
                </div>
              </div>
            </div>
          )}

          <div style={{ marginTop: 6 }}>{people.map(personRow)}</div>

          <div className={`am-chk ${splitOk ? 'ok' : 'er'}`}>
            <span>{chkMsg}</span>
            <b>{chkVal}</b>
          </div>
          <div className="am-note" style={{ marginTop: 10 }}>{summary}</div>

          <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '16px 0 6px' }} />

          {canLink && (
            <>
              <Toggle
                title="Registrar na minha conta"
                sub={link ? `${money(myPaid)} que você adiantou entram como gasto na conta escolhida` : 'Não cria lançamento nas suas contas'}
                on={link}
                onChange={setLink}
              />
              {link && (
                <div className="field">
                  <label>Conta de saída</label>
                  <Dropdown value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    {checkingAccounts.length > 0 && (
                      <optgroup label="Contas correntes">
                        {checkingAccounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </optgroup>
                    )}
                    {creditCardAccounts.length > 0 && (
                      <optgroup label="Cartões de crédito">
                        {creditCardAccounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </optgroup>
                    )}
                  </Dropdown>
                </div>
              )}
              {link && expenseCategories.length > 0 && (
                <div className="field">
                  <label>Categoria na sua conta</label>
                  <Dropdown value={payerCategoryId} onChange={(e) => setPayerCategoryId(e.target.value)}>
                    <option value="">Despesas compartilhadas</option>
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
                    ))}
                  </Dropdown>
                </div>
              )}
            </>
          )}

          <div className="field" style={{ marginTop: 8 }}>
            <label>Anotação</label>
            <input type="text" placeholder="Ex.: combinar o presente" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </>
      )}

      {error && <p style={{ marginTop: 12, fontSize: 12.5, color: 'var(--brick)' }}>{error}</p>}
    </ModalBase>
  );
}
