// Linha e card de um grupo na visão geral de Amigos.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import { fmt, fmtDateFull } from '../../../../shared/utils/format';
import { avatarColors, initials } from '../../../../shared/utils/friends/friendsUi';

function balanceOf(v) {
  if (v > 0) return { color: 'var(--teal)', label: 'você tem a receber' };
  if (v < 0) return { color: 'var(--brick)', label: 'você deve' };
  return { color: 'var(--ink-faint)', label: 'tudo acertado' };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Linha compacta de grupo (visao geral). */
export function GroupRow({ group, onOpen }) {
  const b = balanceOf(group.my_balance);
  return (
    <div className="am-row" onClick={() => onOpen(group)}>
      <span className="am-ic" style={{ background: `${group.color_hex}22`, color: group.color_hex }}>
        {group.icon}
      </span>
      <div className="tx">
        <div className="t1">{group.name}</div>
        <div className="t2">
          {group.member_count} pessoas · {plural(group.expense_count, 'despesa', 'despesas')}
        </div>
      </div>
      <div className="vl">
        <div className="v1" style={{ color: b.color }}>
          {group.my_balance === 0 ? 'Quite' : fmt(Math.abs(group.my_balance), group.currency)}
        </div>
        <div className="v2">{b.label}</div>
      </div>
    </div>
  );
}

/** Cartao de grupo (aba Grupos), igual ao do mockup. */
export function GroupCard({ group, onOpen }) {
  const b = balanceOf(group.my_balance);
  return (
    <button type="button" className="am-g" onClick={() => onOpen(group)}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <span className="am-g-ic" style={{ background: `${group.color_hex}22`, color: group.color_hex }}>
          {group.icon}
        </span>
        <span className={`am-tag${group.simplify_debts ? ' v' : ''}`}>
          {group.simplify_debts ? 'dívidas simplificadas' : 'dívidas originais'}
        </span>
      </div>
      <h4>{group.name}</h4>
      <div className="am-mini">
        criado em {fmtDateFull(group.created_at.slice(0, 10))} · {group.currency} · {plural(group.expense_count, 'despesa', 'despesas')}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
        <div className="am-stack">
          {group.members.slice(0, 5).map((m) => {
            const [bg, fg] = avatarColors(m.user_id);
            return (
              <span key={m.user_id} className="am-av" style={{ background: bg, color: fg }} title={m.name}>
                {initials(m.name)}
              </span>
            );
          })}
        </div>
        <span className="am-mini">
          gasto total <b className="am-mono" style={{ color: 'var(--ink)' }}>{fmt(group.total_spent, group.currency)}</b>
        </span>
      </div>
      <div className="st">
        <span className="am-mini">{b.label}</span>
        <span className="am-mono" style={{ fontSize: 16, fontWeight: 600, color: b.color }}>
          {group.my_balance === 0 ? 'Quite' : fmt(Math.abs(group.my_balance), group.currency)}
        </span>
      </div>
    </button>
  );
}
