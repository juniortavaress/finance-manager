// Relatório "Extrato e cartões": lançamentos do período, movimento por conta e faturas de cartão.
// Usado por: pages/reports/ReportView.jsx

import { reportsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { fmt, fmtDateFull } from '../../../../shared/utils/format';
import { DataTable, Group, Kpis, Note, Section, groupBy, signClass } from '../ReportParts';
import ReportShell from '../ReportShell';
import ReportState from '../ReportState';
import { periodText } from '../../utils/periods';

const STATUS = { open: 'Aberta', closed: 'Fechada', paid: 'Paga' };
const METHOD = { debit: 'Débito', credit: 'Crédito', pix: 'Pix', other: 'Outro' };
const ACCOUNT_TYPE = { checking: 'Conta corrente', credit_card: 'Cartão de crédito' };

export default function StatementReport({ report, start, end, controls, autoPrint, onAutoPrinted }) {
  const { data, loading, initialLoading, error } = useFetch(
    (signal) => reportsApi.statement(start, end, signal),
    [start, end],
  );
  const txs = data?.transactions || [];
  const real = txs.filter((t) => !t.is_transfer && !t.is_invoice_payment);
  const income = real.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = real.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const banks = groupBy(data?.per_account || [], (a) => a.bank);
  // Lançamentos separados por banco e, dentro dele, por conta (na ordem de data).
  const order = new Map((data?.per_account || []).map((a, i) => [a.id, i]));
  const byAccount = groupBy(
    [...txs].sort((a, b) => (order.get(a.account_id) ?? 999) - (order.get(b.account_id) ?? 999)),
    (t) => t.account_id,
  );
  const invoiceDiff = (i) => (i.status === 'paid' || i.paid_amount > 0 ? i.paid_amount - i.total_amount : 0);
  const odd = (data?.invoices || []).filter((i) => Math.abs(invoiceDiff(i)) >= 0.01);

  return (
    <ReportShell
      report={report}
      periodLabel={periodText(start, end)}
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
                { label: 'Lançamentos', value: String(txs.length), note: 'no período', color: '#1C2B29' },
                { label: 'Entradas', value: fmt(income), color: '#0F5C5C' },
                { label: 'Saídas', value: fmt(expense), color: '#A6432C' },
                { label: 'Saldo', value: fmt(income - expense), color: '#C0912F' },
              ]}
            />

            <Section n={1} title="Movimento por conta" aside="por banco">
              {banks.length ? (
                banks.map((g) => (
                  <Group key={g.key} title={g.key} color={g.items[0].bank_color}>
                    <DataTable
                      columns={[
                        { key: 'name', label: 'Conta', align: 'left', render: (r) => <b>{r.name}</b> },
                        { key: 'type', label: 'Tipo', align: 'left', render: (r) => ACCOUNT_TYPE[r.type] || '' },
                        { key: 'income', label: 'Entradas', render: (r) => fmt(r.income) },
                        { key: 'expense', label: 'Saídas', render: (r) => fmt(r.expense) },
                        {
                          key: 'net',
                          label: 'Resultado',
                          render: (r) => <span className={signClass(r.income - r.expense)}>{fmt(r.income - r.expense)}</span>,
                        },
                      ]}
                      rows={g.items}
                    />
                  </Group>
                ))
              ) : (
                <p className="rv-empty">Nada no período.</p>
              )}
            </Section>

            <Section n={2} title="Faturas dos cartões">
              <DataTable
                columns={[
                  { key: 'card', label: 'Cartão', align: 'left' },
                  {
                    key: 'ref',
                    label: 'Fatura',
                    align: 'left',
                    render: (i) => fmtDateFull(i.reference_month).slice(3),
                  },
                  { key: 'due', label: 'Vencimento', render: (i) => fmtDateFull(i.due_date) },
                  { key: 'total', label: 'Total', render: (i) => fmt(i.total_amount) },
                  { key: 'paid', label: 'Pago', render: (i) => fmt(i.paid_amount) },
                  {
                    key: 'diff',
                    label: 'Diferença',
                    render: (i) => {
                      const d = invoiceDiff(i);
                      return Math.abs(d) < 0.01 ? '—' : <span className="neg">{`${d > 0 ? '+' : '−'} ${fmt(Math.abs(d))}`}</span>;
                    },
                  },
                  { key: 'status', label: 'Situação', render: (i) => STATUS[i.status] || i.status },
                ]}
                rows={data.invoices}
                empty="Nenhuma fatura no período."
              />
              {odd.length > 0 && (
                <Note tone="warn">
                  {`${odd.length === 1 ? 'Uma fatura teve' : `${odd.length} faturas tiveram`} pagamento diferente do total das compras lançadas (${odd
                    .map((i) => fmtDateFull(i.reference_month).slice(3))
                    .join(', ')}). Pago a mais (+) costuma ser compra, IOF ou juros que não foram lançados no cartão; pago a menos (−), uma compra lançada que não estava na fatura ou um pagamento que faltou registrar.`}
                </Note>
              )}
            </Section>

            <Section n={3} title="Lançamentos" aside={`${txs.length} no período`}>
              {byAccount.length ? (
                byAccount.map((g) => {
                  const first = g.items[0];
                  const inc = g.items.filter((t) => !t.is_transfer && !t.is_invoice_payment && t.type === 'income');
                  const exp = g.items.filter((t) => !t.is_transfer && !t.is_invoice_payment && t.type === 'expense');
                  const sum = (l) => l.reduce((s, t) => s + t.amount, 0);
                  return (
                    <Group
                      key={g.key}
                      title={`${first.bank} · ${first.account}`}
                      color={first.bank_color}
                      aside={`${g.items.length} lançamentos · + ${fmt(sum(inc))} · − ${fmt(sum(exp))}`}
                    >
                      <DataTable
                        columns={[
                          { key: 'date', label: 'Data', align: 'left', render: (t) => fmtDateFull(t.date) },
                          {
                            key: 'description',
                            label: 'Descrição',
                            align: 'left',
                            render: (t) =>
                              `${t.description}${t.installment_number ? ` (${t.installment_number})` : ''}${t.is_transfer ? ' · transferência' : ''}${t.is_invoice_payment ? ' · pgto. de fatura' : ''}`,
                          },
                          { key: 'category', label: 'Categoria', align: 'left' },
                          {
                            key: 'payment_method',
                            label: 'Forma',
                            align: 'left',
                            render: (t) => METHOD[t.payment_method] || '',
                          },
                          {
                            key: 'amount',
                            label: 'Valor',
                            render: (t) => `${t.type === 'income' ? '+' : '−'} ${fmt(t.amount)}`,
                          },
                        ]}
                        rows={g.items}
                      />
                    </Group>
                  );
                })
              ) : (
                <p className="rv-empty">Nenhum lançamento no período.</p>
              )}
              {data.truncated && (
                <Note tone="warn">Mostrando os primeiros 5.000 lançamentos. Reduza o período para ver todos.</Note>
              )}
              <Note>Transferências e pagamentos de fatura aparecem na lista mas não entram nos totais.</Note>
            </Section>
          </>
        )}
      </ReportState>
    </ReportShell>
  );
}
