// Aba Estatísticas do grupo: resumo, gasto por categoria e maiores despesas.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { CATEGORY_COLORS } from '../../../../shared/utils/friends/sharedCategories';
import { fmtDateShort } from '../../../../shared/utils/format';
import { IconChart } from '../../../../shared/components/icons/index';
import EmptyState from '../../../../shared/components/feedback/EmptyState';
import { Avatar } from './parts';

export default function GroupStatsTab({ expenses, members, myId, money, nameOf, onOpen }) {
  const total = expenses.reduce((s, e) => s + e.total_amount, 0);
  const consumed = expenses.reduce((s, e) => s + (e.participants.find((p) => p.user_id === myId)?.share_amount || 0), 0);
  const paid = expenses.filter((e) => e.paid_by_id === myId).reduce((s, e) => s + e.total_amount, 0);

  const byCategory = {};
  expenses.forEach((e) => {
    const c = e.category || 'Outros';
    byCategory[c] = (byCategory[c] || 0) + e.total_amount;
  });
  const cats = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([cat, value], i) => ({
      cat,
      value,
      pct: total ? Math.round((value / total) * 100) : 0,
      color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
    }));
  const biggest = expenses.slice().sort((a, b) => b.total_amount - a.total_amount).slice(0, 5);

  const summary = [
    ['Gasto total', `${expenses.length} despesas`, money(total)],
    ['Média por pessoa', `${members.length} pessoas`, money(members.length ? total / members.length : 0)],
    ['Sua parte', 'o que realmente foi seu', money(consumed)],
    ['Você adiantou', 'pago do seu bolso', money(paid)],
  ];

  return (
    <>
      <div className="am-two" style={{ gridTemplateColumns: '1fr 1fr', alignItems: 'stretch' }}>
        <div className="am-card">
          <div className="am-card-h">
            <h3>Resumo do grupo</h3>
          </div>
          {summary.map(([title, sub, value]) => (
            <div className="am-row static" key={title}>
              <div className="tx">
                <div className="t1">{title}</div>
                <div className="t2">{sub}</div>
              </div>
              <div className="vl">
                <div className="v1">{value}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="am-card">
          <div className="am-card-h">
            <h3>Gasto por categoria</h3>
          </div>
          <div className="am-pad">
            {cats.length === 0 && <EmptyState icon={IconChart} title="Sem despesas ainda" subtitle="O gasto por categoria aparece quando houver despesas." />}
            {cats.map((c) => (
              <div className="am-bar" key={c.cat}>
                <span>{c.cat}</span>
                <div className="tr">
                  <div className="fl" style={{ width: `${c.pct}%`, background: c.color }} />
                </div>
                <span className="n">{money(c.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="am-card" style={{ marginTop: 16 }}>
        <div className="am-card-h">
          <h3>Maiores despesas</h3>
        </div>
        {biggest.length === 0 && <EmptyState icon={IconChart} title="Sem despesas ainda" subtitle="As maiores despesas do grupo aparecem aqui." />}
        {biggest.map((e) => (
          <div className="am-row" key={e.id} onClick={() => onOpen(e)}>
            <Avatar person={e.paid_by} />
            <div className="tx">
              <div className="t1">{e.description}</div>
              <div className="t2">
                {nameOf(e.paid_by_id)} pagou · {e.category || 'Outros'}
              </div>
            </div>
            <div className="vl">
              <div className="v1">{money(e.total_amount)}</div>
              <div className="v2">{fmtDateShort(e.date)}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
