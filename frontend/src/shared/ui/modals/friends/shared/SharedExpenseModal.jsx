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
import { HELP, MODES, splitCheck, splitSummary, toCents } from './expenseSplitText';
import { ItemsEditor, PayersSection, PersonRow } from './ExpenseSplitParts';
import { PayerAccountFields, ScopePicker } from './ExpenseFormParts';
import { computeSplit } from '../../../../utils/friends/splitModes';
import { splitEqualPreview } from '../../../../utils/friends/split';
import { IconTrash } from '../../../../components/icons/index';
import ModalBase from '../../ModalBase';
import ConfirmDeleteModal from '../../shared/ConfirmDeleteModal';
import CurrencyInput from '../../../../components/forms/CurrencyInput';
import { localIsoDate } from '../../../../utils/date';

const toPerson = (m) => (m.user ? m.user : { id: m.user_id, name: m.name });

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

  const { chkMsg, chkVal } = splitCheck({ result, splitOk, total, sumParts, money });
  const summary = splitSummary({ ok: splitOk && payersOk, myPaid, myPart, money });
  const split = { off, setOff, parts, mode, shares, setShares, pct, setPct, vals, setValues, adjust, setAdjust, itemList, paidMap, money, nameOf, myId };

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
          <button type="button" className="modal-delete-trigger" aria-label="Excluir" onClick={() => setDeleteOpen(true)}>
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
        <ScopePicker
          fixedFriend={fixedFriend}
          friendUserId={friendUserId}
          friendRef={friendRef}
          commonGroups={commonGroups}
          scope={scope}
          pickScope={pickScope}
          friends={friends}
          groups={groups}
        />
      )}

      {scope && people.length > 0 && (
        <>
          <PayersSection
            people={people}
            nameOf={nameOf}
            multi={multi}
            setMulti={setMulti}
            payerId={payerId}
            setPayerId={setPayerId}
            payerAmounts={payerAmounts}
            setPayerAmounts={setPayerAmounts}
            payersOk={payersOk}
            paidSum={paidSum}
            total={total}
            money={money}
          />

          <div className="am-sec" style={{ marginTop: 16 }}>Como dividir</div>
          <div className="am-seg2">
            {MODES.map(([k, label]) => (
              <button type="button" key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{label}</button>
            ))}
          </div>
          <p className="am-hint" style={{ margin: '8px 0 4px' }}>{HELP[mode]}</p>

          {mode === 'items' && (
            <ItemsEditor
              items={items}
              setItems={setItems}
              people={people}
              active={active}
              nameOf={nameOf}
              currency={currency}
              total={total}
              itemsTotal={itemsTotal}
              money={money}
            />
          )}

          <div style={{ marginTop: 6 }}>
            {people.map((p) => (
              <PersonRow key={p.id} p={p} split={split} />
            ))}
          </div>

          <div className={`am-chk ${splitOk ? 'ok' : 'er'}`}>
            <span>{chkMsg}</span>
            <b>{chkVal}</b>
          </div>
          <div className="am-note" style={{ marginTop: 10 }}>{summary}</div>

          <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '16px 0 6px' }} />

          {canLink && (
            <PayerAccountFields
              link={link}
              setLink={setLink}
              myPaid={myPaid}
              money={money}
              accountId={accountId}
              setAccountId={setAccountId}
              checkingAccounts={checkingAccounts}
              creditCardAccounts={creditCardAccounts}
              payerCategoryId={payerCategoryId}
              setPayerCategoryId={setPayerCategoryId}
              expenseCategories={expenseCategories}
            />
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
