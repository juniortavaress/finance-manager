// Relatório "Visão geral financeira": entradas, saídas, categorias, evolução mensal e contas.
// Usado por: pages/reports/ReportView.jsx

import { reportsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { fmt, monthLabel } from '../../../../shared/utils/format';
import { fmtDateFull } from '../../../../shared/utils/format';
import { BarList, DataTable, Kpis, Note, PairChart, Section } from '../ReportParts';
import ReportShell from '../ReportShell';
import { periodText } from '../../utils/periods';
import ReportState from '../ReportState';

const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1).replace('.', ',')}%` : '—');
const delta = (cur, prev) => {
  if (!prev) return 'sem período anterior para comparar';
  const d = ((cur - prev) / prev) * 100;
  return `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(0)}% vs. período anterior`;
};

export default function OverviewReport({ report, start, end, controls, autoPrint, onAutoPrinted }) {
  const { data, loading, initialLoading, error } = useFetch(
    (signal) => reportsApi.overview(start, end, signal),
    [start, end],
  );
  const netInvested = data?.net_invested || 0;
  const hasInvest = !!data && (data.invested > 0 || data.redeemed > 0);
  // Destino do dinheiro: categorias de gasto e, se houve aporte líquido, os investimentos.
  const destinations = data
    ? [
        ...data.expense_by_category.map((c) => ({ label: `${c.icon || ''} ${c.name}`.trim(), value: c.total, color: c.color })),
        ...(netInvested > 0 ? [{ label: '📈 Investimentos (aportes)', value: netInvested, color: '#C0912F' }] : []),
      ].sort((a, b) => b.value - a.value)
    : [];
  const destTotal = destinations.reduce((s, d) => s + d.value, 0);
  const sources = data
    ? [
        ...data.income_by_category,
        ...(netInvested < 0
          ? [{ name: 'Resgates de investimentos', icon: '📈', count: null, total: -netInvested, resgate: true }]
          : []),
      ]
    : [];
  const sourceTotal = sources.reduce((s, c) => s + c.total, 0);
  const label = periodText(start, end);

  return (
    <ReportShell
      report={report}
      periodLabel={label}
      controls={controls}
      ready={!!data}
      refreshing={loading && !!data}
      autoPrint={autoPrint}
      onAutoPrinted={onAutoPrinted}
    >
      <ReportState loading={initialLoading} error={error} data={data}>
        {data && (
          <>
            <Kpis
              items={[
                {
                  label: 'Entradas',
                  value: fmt(data.income),
                  note: delta(data.income, data.previous.income),
                  color: '#0F5C5C',
                },
                {
                  label: 'Saídas',
                  value: fmt(data.expense),
                  note: delta(data.expense, data.previous.expense),
                  color: '#A6432C',
                },
                {
                  label: 'Saldo do período',
                  value: fmt(data.balance),
                  note: data.balance >= 0 ? 'sobrou' : 'faltou',
                  color: '#C0912F',
                },
                {
                  label: 'Investido no período',
                  value: fmt(netInvested),
                  note: hasInvest
                    ? `aportes ${fmt(data.invested)} · resgates ${fmt(data.redeemed)}`
                    : 'nenhum aporte ou resgate',
                  color: '#1C2B29',
                },
              ]}
            />

            <Section n={1} title="Evolução mês a mês">
              {data.months.length > 1 && (
                <PairChart
                  months={data.months.map((m) => ({
                    label: monthLabel(m.month),
                    a: m.income,
                    b: m.expense,
                    c: m.net_invested,
                  }))}
                  cLabel={hasInvest ? 'Investido' : undefined}
                />
              )}
              <DataTable
                columns={[
                  { key: 'm', label: 'Mês', align: 'left', render: (m) => `${monthLabel(m.month)}/${m.year}` },
                  { key: 'income', label: 'Entradas', render: (m) => fmt(m.income) },
                  { key: 'expense', label: 'Saídas', render: (m) => fmt(m.expense) },
                  { key: 'balance', label: 'Saldo', render: (m) => fmt(m.balance) },
                  ...(hasInvest
                    ? [
                        { key: 'net_invested', label: 'Investido', render: (m) => fmt(m.net_invested) },
                        { key: 'free', label: 'Ficou em conta', render: (m) => fmt(m.balance - m.net_invested) },
                      ]
                    : []),
                ]}
                rows={data.months}
                total={{
                  m: 'Total',
                  income: fmt(data.income),
                  expense: fmt(data.expense),
                  balance: fmt(data.balance),
                  net_invested: fmt(netInvested),
                  free: fmt(data.balance - netInvested),
                }}
              />
              {hasInvest && (
                <Note>
                  Investido = dinheiro que saiu das contas para as corretoras menos o que voltou delas. Comprar e vender
                  ativos dentro da corretora não muda esse valor.
                </Note>
              )}
            </Section>

            <Section n={2} title="Para onde foi o dinheiro" aside="gastos por categoria e investimentos">
              {destinations.length ? (
                <BarList
                  items={destinations.map((d) => ({ ...d, text: `${fmt(d.value)} · ${pct(d.value, destTotal)}` }))}
                />
              ) : (
                <p className="rv-empty">Nenhuma saída no período.</p>
              )}
            </Section>

            <Section n={3} title="De onde veio o dinheiro" aside="entradas por categoria">
              <DataTable
                columns={[
                  { key: 'name', label: 'Categoria', align: 'left', render: (c) => `${c.icon || ''} ${c.name}`.trim() },
                  { key: 'count', label: 'Lançamentos', render: (c) => c.count ?? '—' },
                  { key: 'total', label: 'Total', render: (c) => fmt(c.total) },
                  { key: 'pct', label: '%', render: (c) => pct(c.total, sourceTotal) },
                ]}
                rows={sources}
                empty="Nenhuma entrada no período."
              />
              {sources.some((c) => c.dividends) && (
                <Note>
                  Proventos de investimentos são os dividendos, rendimentos e JCP que caíram na corretora. Vendas de
                  ativos não aparecem aqui: o dinheiro continua na corretora.
                </Note>
              )}
            </Section>

            <Section n={4} title="Maiores despesas">
              <DataTable
                columns={[
                  { key: 'date', label: 'Data', align: 'left', render: (t) => fmtDateFull(t.date) },
                  { key: 'description', label: 'Descrição', align: 'left' },
                  { key: 'category', label: 'Categoria', align: 'left' },
                  { key: 'amount', label: 'Valor', render: (t) => fmt(t.amount) },
                ]}
                rows={data.top_expenses}
                empty="Nenhuma despesa no período."
              />
            </Section>

            <Section n={5} title="Saldo das contas" aside="posição de hoje">
              <DataTable
                columns={[
                  { key: 'name', label: 'Conta', align: 'left' },
                  { key: 'bank', label: 'Banco', align: 'left' },
                  { key: 'balance', label: 'Saldo', render: (a) => fmt(a.balance, a.currency) },
                ]}
                rows={data.accounts}
                empty="Nenhuma conta cadastrada."
              />
              <Note>
                Não entram transferências entre contas nem pagamentos de fatura, para não contar o mesmo dinheiro duas
                vezes.
              </Note>
            </Section>
          </>
        )}
      </ReportState>
    </ReportShell>
  );
}
