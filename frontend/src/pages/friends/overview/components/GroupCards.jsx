import { fmt } from '../../../../utils/format';

function balanceOf(v) {
  if (v > 0) return { color: 'var(--teal)', label: 'a receber' };
  if (v < 0) return { color: 'var(--brick)', label: 'você deve' };
  return { color: 'var(--ink-faint)', label: 'quites' };
}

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
        <div className="t2">{group.member_count} pessoas</div>
      </div>
      <div className="vl">
        <div className="v1" style={{ color: b.color }}>
          {group.my_balance === 0 ? 'Quite' : fmt(Math.abs(group.my_balance))}
        </div>
        <div className="v2">{b.label}</div>
      </div>
    </div>
  );
}

/** Cartao de grupo (aba Grupos). */
export function GroupCard({ group, onOpen }) {
  const b = balanceOf(group.my_balance);
  return (
    <button type="button" className="am-g" onClick={() => onOpen(group)}>
      <span className="am-g-ic" style={{ background: `${group.color_hex}22`, color: group.color_hex }}>
        {group.icon}
      </span>
      <h4>{group.name}</h4>
      <div className="am-mini">
        {group.member_count} pessoas · {group.simplify_debts ? 'dívidas simplificadas' : 'dívidas originais'}
      </div>
      <div className="st">
        <span className="am-mini">{b.label}</span>
        <span className="am-mono" style={{ fontSize: 16, fontWeight: 600, color: b.color }}>
          {group.my_balance === 0 ? '—' : fmt(Math.abs(group.my_balance))}
        </span>
      </div>
    </button>
  );
}
