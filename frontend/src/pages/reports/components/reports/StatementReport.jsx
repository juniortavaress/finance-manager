// Relatório "Extrato e cartões": lançamentos do período, movimento por conta e faturas de cartão.
// Usado por: pages/reports/ReportView.jsx

import { reportsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { fmt, fmtDateFull } from '../../../../shared/utils/format';
import { DataTable, Kpis, Note, Section } from '../ReportParts';
import ReportShell from '../ReportShell';
import ReportState from '../ReportState';
import { periodText } from '../../utils/periods';

const STATUS = { open: 'Aberta', closed: 'Fechada', paid: 'Paga' };
const METHOD = { debit: 'Débito', credit: 'Crédito', pix: 'Pix', other: 'Outro' };

export default function StatementReport({ report, start, end, controls, autoPrint, onAutoPrinted }) {
  const { data, initialLoading, error } = useFetch(() => reportsApi.statement(start, end), [start, end]);
  const txs = data?.transactions || [];
  const real = txs.filter((t) => !t.is_transfer && !t.is_invoice_payment);
  const income = real.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = real.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  return (
    <ReportShell
      report={report}
      periodLabel={periodText(start, end)}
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
                { label: 'Lançamentos', value: String(txs.length), note: 'no período', color: '#1C2B29' },
                { label: 'Entradas', value: fmt(income), color: '#0F5C5C' },
                { label: 'Saídas', value: fmt(expense), color: '#A6432C' },
                { label: 'Saldo', value: fmt(income - expense), color: '#C0912F' },
              ]}
            />

            <Section n={1} title="Movimento por conta">
              <DataTable
                columns={[
                  { key: 'name', label: 'Conta', align: 'left' },
                  { key: 'income', label: 'Entradas', render: (r) => fmt(r.income) },
                  { key: 'expense', label: 'Saídas', render: (r) => fmt(r.expense) },
                  { key: 'net', label: 'Resultado', render: (r) => fmt(r.income - r.expense) },
                ]}
                rows={data.per_account}
              />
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
                  { key: 'status', label: 'Situação', render: (i) => STATUS[i.status] || i.status },
                ]}
                rows={data.invoices}
                empty="Nenhuma fatura no período."
              />
            </Section>

            <Section n={3} title="Lançamentos" aside={`${txs.length} no período`}>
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
                  { key: 'account', label: 'Conta', align: 'left' },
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
                rows={txs}
                empty="Nenhum lançamento no período."
              />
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
