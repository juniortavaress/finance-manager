// Relatório "Carteira de investimentos": posição, alocação, compras e vendas e proventos do período.
// Usado por: pages/reports/ReportView.jsx

import { reportsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { fmt, fmtDateFull, monthLabel } from '../../../../shared/utils/format';
import { BarList, DataTable, Kpis, Note, Section, SingleChart } from '../ReportParts';
import ReportShell from '../ReportShell';
import ReportState from '../ReportState';
import { periodText } from '../../utils/periods';

const TYPE_LABEL = {
  renda_fixa: 'Renda fixa',
  acoes: 'Ações',
  fii: 'FIIs',
  fundos: 'Fundos',
  etf: 'ETFs',
  cripto: 'Cripto',
  outro: 'Outros',
};
const TYPE_COLOR = {
  renda_fixa: '#0F5C5C',
  acoes: '#C0912F',
  fii: '#A6432C',
  fundos: '#5C6D6A',
  etf: '#1C2B29',
  cripto: '#8B9A97',
  outro: '#B7C2BD',
};
const KIND = {
  dividendo: 'Dividendo',
  rendimento: 'Rendimento',
  jcp: 'JCP',
  cupom: 'Cupom',
  bonificacao: 'Bonificação',
  extraordinario: 'Extraordinário',
  outro: 'Outro',
};
const qty = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 6 });
const pct = (v) => (v == null ? '—' : `${v.toFixed(1).replace('.', ',')}%`);

export default function PortfolioReport({ report, start, end, controls, autoPrint, onAutoPrinted }) {
  const { data, initialLoading, error } = useFetch(() => reportsApi.portfolio(start, end), [start, end]);
  const buys = (data?.trades || []).filter((t) => t.type === 'buy');
  const sells = (data?.trades || []).filter((t) => t.type === 'sell');
  const resultPct = data?.invested_total > 0 ? (data.result_total / data.invested_total) * 100 : null;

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
                {
                  label: 'Valor atual',
                  value: fmt(data.value_total),
                  note: 'em reais, cotação mais recente',
                  color: '#0F5C5C',
                },
                {
                  label: 'Investido',
                  value: fmt(data.invested_total),
                  note: 'custo das posições abertas',
                  color: '#1C2B29',
                },
                { label: 'Resultado', value: fmt(data.result_total), note: pct(resultPct), color: '#C0912F' },
                {
                  label: 'Proventos no período',
                  value: fmt(data.dividends_total),
                  note: `${data.dividends.length} recebimentos`,
                  color: '#A6432C',
                },
              ]}
            />

            <Section n={1} title="Alocação" aside="por tipo de ativo">
              {data.allocation.length ? (
                <BarList
                  items={data.allocation.map((a) => ({
                    label: TYPE_LABEL[a.type] || a.type,
                    value: a.value,
                    color: TYPE_COLOR[a.type],
                    text: `${fmt(a.value)} · ${pct((a.value / data.value_total) * 100)}`,
                  }))}
                />
              ) : (
                <p className="rv-empty">Nenhum ativo em carteira.</p>
              )}
            </Section>

            <Section n={2} title="Posição por ativo" aside="hoje">
              <DataTable
                columns={[
                  { key: 'name', label: 'Ativo', align: 'left', render: (p) => <b>{p.code || p.name}</b> },
                  { key: 'type', label: 'Tipo', align: 'left', render: (p) => TYPE_LABEL[p.type] || p.type },
                  { key: 'quantity', label: 'Qtd.', render: (p) => qty(p.quantity) },
                  { key: 'avg', label: 'Preço médio', render: (p) => fmt(p.avg_unit_price, p.currency) },
                  { key: 'invested', label: 'Investido', render: (p) => fmt(p.invested, p.currency) },
                  { key: 'current', label: 'Atual', render: (p) => fmt(p.current ?? p.invested, p.currency) },
                  { key: 'ret', label: 'Retorno', render: (p) => pct(p.return_pct) },
                ]}
                rows={data.positions}
                total={{
                  name: 'Total (R$)',
                  invested: fmt(data.invested_total),
                  current: fmt(data.value_total),
                  ret: pct(resultPct),
                }}
                empty="Nenhum ativo em carteira."
              />
              <Note>Retorno inclui a valorização e os proventos recebidos sobre o valor investido.</Note>
            </Section>

            <Section n={3} title="Compras e vendas" aside={`${buys.length} compras · ${sells.length} vendas`}>
              <DataTable
                columns={[
                  { key: 'date', label: 'Data', align: 'left', render: (t) => fmtDateFull(t.date) },
                  {
                    key: 'type',
                    label: 'Operação',
                    align: 'left',
                    render: (t) => (t.type === 'buy' ? 'Compra' : 'Venda'),
                  },
                  { key: 'name', label: 'Ativo', align: 'left', render: (t) => t.code || t.name },
                  { key: 'quantity', label: 'Qtd.', render: (t) => qty(t.quantity) },
                  { key: 'unit', label: 'Preço', render: (t) => fmt(t.unit_price, t.currency) },
                  { key: 'fee', label: 'Taxas', render: (t) => fmt(t.fee, t.currency) },
                  { key: 'total', label: 'Total', render: (t) => fmt(t.total, t.currency) },
                ]}
                rows={data.trades}
                empty="Nenhuma compra ou venda no período."
              />
            </Section>

            <Section n={4} title="Proventos" aside="recebidos no período">
              {data.dividends_by_month.length > 1 && (
                <SingleChart
                  months={data.dividends_by_month.map((m) => ({
                    label: monthLabel(Number(m.month.slice(5))),
                    value: m.total,
                  }))}
                />
              )}
              {data.dividends_by_asset.length > 0 && (
                <BarList
                  items={data.dividends_by_asset
                    .slice(0, 8)
                    .map((a) => ({ label: a.name, value: a.total, color: '#C0912F' }))}
                />
              )}
              <DataTable
                columns={[
                  { key: 'date', label: 'Data', align: 'left', render: (d) => fmtDateFull(d.date) },
                  { key: 'name', label: 'Ativo', align: 'left', render: (d) => d.code || d.name },
                  { key: 'kind', label: 'Tipo', align: 'left', render: (d) => KIND[d.kind] || d.kind },
                  { key: 'amount', label: 'Valor', render: (d) => fmt(d.amount, d.currency) },
                ]}
                rows={data.dividends}
                empty="Nenhum provento no período."
              />
            </Section>
          </>
        )}
      </ReportState>
    </ReportShell>
  );
}
