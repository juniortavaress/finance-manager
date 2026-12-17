// Partes do formulário de despesa dividida: quem pagou, itens, linha de cada pessoa e controles.
// Usado por:
//   - shared/ui/modals/friends/shared/ExpenseFormParts.jsx
//   - shared/ui/modals/friends/shared/SharedExpenseModal.jsx

import CurrencyInput from '../../../../components/forms/CurrencyInput';
import { IconCheck } from '../../../../components/icons/index';
import { currencySymbol, maskToNumber, numberToMasked } from '../../../../utils/currency';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';
import { toCents } from './expenseSplitText';

export function Stepper({ text, onMinus, onPlus }) {
  return (
    <div className="am-stp">
      <button type="button" onClick={onMinus}>−</button>
      <span>{text}</span>
      <button type="button" onClick={onPlus}>+</button>
    </div>
  );
}

export function Toggle({ title, sub, on, onChange, disabled }) {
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

  export function PersonRow({ p, split }) {
const { off, setOff, parts, mode, shares, setShares, pct, setPct, vals, setValues, adjust, setAdjust, itemList, paidMap, money, nameOf, myId } = split;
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
    <div className={`am-prow${on ? '' : ' off'}`} onClick={() => setOff({ ...off, [p.id]: on })} style={{ cursor: 'pointer' }}>
      <span className={`am-ck${on ? ' on' : ''}`}>{on && <IconCheck />}</span>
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
}

/** "Quem pagou": uma pessoa ou várias, com quanto cada uma adiantou. */
export function PayersSection({ people, nameOf, multi, setMulti, payerId, setPayerId, payerAmounts, setPayerAmounts, payersOk, paidSum, total, money }) {
  return (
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
    </>
  );
}

/** Modo "Itens": cada item com valor e quem consumiu; a taxa de serviço entra proporcional. */
export function ItemsEditor({ items, setItems, people, active, nameOf, currency, total, itemsTotal, money }) {
  return (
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
  );
}
