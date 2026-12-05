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
  const { data, initialLoading, error } = useFetch(() => reportsApi.overview(start, end), [start, end]);
  const label = periodText(start, end);

  return (
    <ReportShell
      report={report}
      periodLabel={label}
      controls={controls}
      ready={!!data}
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
                  label: 'Taxa de poupança',
                  value: data.income > 0 ? pct(Math.max(data.balance, 0), data.income) : '—',
                  note: 'saldo ÷ entradas',
                  color: '#1C2B29',
                },
              ]}
            />

            <Section n={1} title="Evolução mês a mês">
              {data.months.length > 1 && (
                <PairChart
                  months={data.months.map((m) => ({ label: monthLabel(m.month), a: m.income, b: m.expense }))}
                />
              )}
              <DataTable
                columns={[
                  { key: 'm', label: 'Mês', align: 'left', render: (m) => `${monthLabel(m.month)}/${m.year}` },
                  { key: 'income', label: 'Entradas', render: (m) => fmt(m.income) },
                  { key: 'expense', label: 'Saídas', render: (m) => fmt(m.expense) },
                  { key: 'balance', label: 'Saldo', render: (m) => fmt(m.balance) },
                ]}
                rows={data.months}
                total={{ m: 'Total', income: fmt(data.income), expense: fmt(data.expense), balance: fmt(data.balance) }}
              />
            </Section>

            <Section n={2} title="Para onde foi o dinheiro" aside="saídas por categoria">
              {data.expense_by_category.length ? (
                <BarList
                  items={data.expense_by_category.map((c) => ({
                    label: `${c.icon || ''} ${c.name}`.trim(),
                    value: c.total,
                    color: c.color,
                    text: `${fmt(c.total)} · ${pct(c.total, data.expense)}`,
                  }))}
                />
              ) : (
                <p className="rv-empty">Nenhuma saída no período.</p>
              )}
            </Section>

            <Section n={3} title="De onde veio o dinheiro" aside="entradas por categoria">
              <DataTable
                columns={[
                  { key: 'name', label: 'Categoria', align: 'left', render: (c) => `${c.icon || ''} ${c.name}`.trim() },
                  { key: 'count', label: 'Lançamentos' },
                  { key: 'total', label: 'Total', render: (c) => fmt(c.total) },
                  { key: 'pct', label: '%', render: (c) => pct(c.total, data.income) },
                ]}
                rows={data.income_by_category}
                empty="Nenhuma entrada no período."
              />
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
