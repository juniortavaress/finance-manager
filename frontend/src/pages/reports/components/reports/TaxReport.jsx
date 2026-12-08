// Relatório "Apoio ao Imposto de Renda": fichas do IRPF montadas com os dados do app para o ano-base.
// Usado por: pages/reports/ReportView.jsx

import { reportsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { fmt, fmtDateFull, monthLabel } from '../../../../shared/utils/format';
import { DataTable, Kpis, Note, Section } from '../ReportParts';
import ReportShell from '../ReportShell';
import ReportState from '../ReportState';

const CLASS_LABEL = { acoes: 'Ações', fii: 'FIIs', etf: 'ETFs', cripto: 'Cripto' };
const POOL_LABEL = { comum: 'Ações e ETFs', fii: 'FIIs' };
const qty = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 6 });
const Tag = ({ conf }) => (conf === 'confirmado' ? null : <span className="rv-tag">conferir código</span>);

export default function TaxReport({ report, year, controls, autoPrint, onAutoPrinted }) {
  const { data, loading, initialLoading, error } = useFetch((signal) => reportsApi.tax(year, signal), [year]);
  const isento = (data?.income_items || []).filter((i) => i.sheet === 'isento');
  const exclusiva = (data?.income_items || []).filter((i) => i.sheet === 'exclusiva');
  const outros = (data?.income_items || []).filter((i) => i.sheet === 'outro');
  const sum = (rows) => rows.reduce((s, r) => s + r.total, 0);
  const brAssets = (data?.assets || []).filter((a) => !a.foreign && (a.qty_end > 0 || a.qty_prev > 0));
  const foreign = (data?.assets || []).filter((a) => a.foreign && (a.qty_end > 0 || a.qty_prev > 0));
  const varRows = (data?.variable || []).flatMap((m) => m.classes.map((c) => ({ ...c, month: m.month })));
  const poolRows = (data?.variable || []).flatMap((m) =>
    m.pools.map((p) => ({ ...p, month: m.month, darf: m.darf_6015, carried: m.darf_carried })),
  );
  const problems = (data?.checks || []).filter((c) => !c.ok);

  return (
    <ReportShell
      report={report}
      periodLabel={`Ano-base ${year} · declaração ${year + 1}`}
      titleAside={controls}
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
                  label: 'Bens e direitos 31/12',
                  value: fmt(data.equity_total),
                  note: 'investimentos + contas, em reais',
                  color: '#0F5C5C',
                },
                { label: 'Isentos', value: fmt(sum(isento)), note: 'dividendos e FIIs', color: '#C0912F' },
                {
                  label: 'Tributação exclusiva',
                  value: fmt(sum(exclusiva)),
                  note: 'JCP e similares',
                  color: '#A6432C',
                },
                {
                  label: 'Imposto estimado (DARF)',
                  value: fmt(data.variable_tax_total),
                  note: 'renda variável no ano',
                  color: '#1C2B29',
                },
              ]}
            />

            <Section n={1} title="Preciso declarar?" aside="critérios de obrigatoriedade">
              <ul className="rv-check">
                {data.obligation.map((o) => (
                  <li key={o.key} className={o.hit === true ? 'hit' : o.hit === false ? 'no' : 'unk'}>
                    <b>{o.hit === true ? 'Sim' : o.hit === false ? 'Não' : 'Verifique'}</b>
                    <span>
                      {o.label}
                      <small>{o.detail}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <Note>
                Basta atender a um critério. Há outros (renda rural, ganho de capital em venda de imóvel, entre outros)
                que o app não consegue verificar.
              </Note>
            </Section>

            <Section n={2} title="Bens e Direitos" aside="posição em 31/12, ao custo de aquisição">
              <DataTable
                columns={[
                  {
                    key: 'code',
                    label: 'Grupo / Código',
                    align: 'left',
                    render: (a) => (
                      <>
                        {a.grupo}
                        {a.codigo === '—' ? '' : `-${a.codigo}`} <Tag conf={a.confidence} />
                      </>
                    ),
                  },
                  {
                    key: 'discr',
                    label: 'Discriminação',
                    align: 'left',
                    render: (a) => <span className="rv-wrap">{a.discrimination}</span>,
                  },
                  { key: 'prev', label: `31/12/${year - 1}`, render: (a) => fmt(a.cost_prev) },
                  { key: 'end', label: `31/12/${year}`, render: (a) => fmt(a.cost_end) },
                ]}
                rows={brAssets}
                total={{
                  code: 'Total',
                  prev: fmt(brAssets.reduce((s, a) => s + a.cost_prev, 0)),
                  end: fmt(brAssets.reduce((s, a) => s + a.cost_end, 0)),
                }}
                empty="Nenhum ativo em carteira nesse ano."
              />
              {brAssets.some((a) => a.projected_end != null) && (
                <Note>
                  Renda fixa: o custo acima é o valor aplicado. O valor projetado em 31/12 (referência) foi:{' '}
                  {brAssets
                    .filter((a) => a.projected_end != null)
                    .map((a) => `${a.name} ${fmt(a.projected_end)}`)
                    .join('; ')}
                  . Para declarar, use o saldo do informe do banco ou corretora.
                </Note>
              )}
              <Note>
                O CNPJ de cada companhia está no informe de rendimentos da corretora; ele é pedido ao discriminar ações
                e FIIs.
              </Note>
              {foreign.length > 0 && (
                <>
                  <h4 className="rv-sub">No exterior (moeda original, fora dos totais)</h4>
                  <DataTable
                    columns={[
                      { key: 'name', label: 'Ativo', align: 'left', render: (a) => a.code || a.name },
                      { key: 'currency', label: 'Moeda', align: 'left' },
                      { key: 'qty', label: 'Qtd. em 31/12', render: (a) => qty(a.qty_end) },
                      { key: 'cost', label: 'Custo em 31/12', render: (a) => fmt(a.cost_end, a.currency) },
                    ]}
                    rows={foreign}
                  />
                </>
              )}
            </Section>

            <Section n={3} title="Contas bancárias" aside="Bens e Direitos, grupo 06 · código 01 (conferir)">
              <DataTable
                columns={[
                  { key: 'name', label: 'Conta', align: 'left' },
                  { key: 'balance', label: `Saldo em 31/12/${year}`, render: (b) => fmt(b.balance, b.currency) },
                  { key: 'req', label: 'Declarar', render: (b) => (b.required ? 'sim' : 'dispensado') },
                ]}
                rows={data.bank_accounts}
                empty="Nenhuma conta corrente."
              />
              <Note>
                Contas com saldo de até R$ 140 em 31/12 são dispensadas. Contas em moeda estrangeira vão com o valor em
                reais pela cotação de 31/12 e a localização do país.
              </Note>
            </Section>

            <Section n={4} title="Rendimentos isentos e não tributáveis">
              <DataTable
                columns={[
                  {
                    key: 'codigo',
                    label: 'Código',
                    align: 'left',
                    render: (r) => (
                      <>
                        {r.codigo} <Tag conf={r.confidence} />
                      </>
                    ),
                  },
                  { key: 'label', label: 'Tipo', align: 'left' },
                  { key: 'asset', label: 'Fonte pagadora', align: 'left' },
                  { key: 'total', label: 'Valor no ano', render: (r) => fmt(r.total) },
                ]}
                rows={isento}
                total={{ codigo: 'Total', total: fmt(sum(isento)) }}
                empty="Nenhum rendimento isento no ano."
              />
              <Note>
                Para dividendos, informe também o CNPJ da empresa pagadora. A ficha pede um lançamento por fonte.
              </Note>
            </Section>

            <Section n={5} title="Tributação exclusiva ou definitiva">
              <DataTable
                columns={[
                  {
                    key: 'codigo',
                    label: 'Código',
                    align: 'left',
                    render: (r) => (
                      <>
                        {r.codigo} <Tag conf={r.confidence} />
                      </>
                    ),
                  },
                  { key: 'label', label: 'Tipo', align: 'left' },
                  { key: 'asset', label: 'Fonte pagadora', align: 'left' },
                  { key: 'total', label: 'Valor líquido', render: (r) => fmt(r.total) },
                ]}
                rows={exclusiva}
                total={{ codigo: 'Total', total: fmt(sum(exclusiva)) }}
                empty="Nenhum rendimento com tributação exclusiva no ano."
              />
              <Note>
                JCP é declarado pelo valor líquido (o imposto já foi retido na fonte). Rendimentos de CDB e Tesouro vêm
                no informe da instituição.
              </Note>
              {outros.length > 0 && (
                <>
                  <h4 className="rv-sub">Proventos sem enquadramento automático</h4>
                  <DataTable
                    columns={[
                      { key: 'asset', label: 'Ativo', align: 'left' },
                      { key: 'label', label: 'Tipo', align: 'left' },
                      { key: 'total', label: 'Valor', render: (r) => fmt(r.total) },
                    ]}
                    rows={outros}
                  />
                </>
              )}
            </Section>

            <Section n={6} title="Renda variável, mês a mês" aside="ações, FIIs, ETFs e cripto no Brasil">
              <DataTable
                columns={[
                  { key: 'month', label: 'Mês', align: 'left', render: (r) => monthLabel(r.month) },
                  { key: 'class', label: 'Classe', align: 'left', render: (r) => CLASS_LABEL[r.class] },
                  { key: 'sold', label: 'Vendas', render: (r) => fmt(r.sold) },
                  { key: 'profit', label: 'Resultado', render: (r) => fmt(r.profit) },
                  { key: 'note', label: 'Observação', align: 'left', render: (r) => (r.exempt ? 'isento' : r.note || '') },
                ]}
                rows={varRows}
                empty="Nenhuma venda em bolsa nem de cripto no ano."
              />
              {poolRows.length > 0 && (
                <>
                  <h4 className="rv-sub">Apuração do imposto (ficha Renda Variável)</h4>
                  <DataTable
                    columns={[
                      { key: 'month', label: 'Mês', align: 'left', render: (r) => monthLabel(r.month) },
                      { key: 'pool', label: 'Caixa', align: 'left', render: (r) => POOL_LABEL[r.pool] },
                      { key: 'result', label: 'Resultado', render: (r) => fmt(r.result) },
                      { key: 'used', label: 'Prejuízo usado', render: (r) => fmt(r.used_loss) },
                      { key: 'taxable', label: 'Base', render: (r) => fmt(r.taxable) },
                      { key: 'tax', label: 'Imposto', render: (r) => `${fmt(r.tax)} (${r.rate_pct}%)` },
                      { key: 'loss', label: 'Prejuízo a compensar', render: (r) => fmt(r.loss_after) },
                    ]}
                    rows={poolRows}
                  />
                </>
              )}
              <DataTable
                columns={[
                  { key: 'k', label: 'Prejuízo a compensar', align: 'left' },
                  { key: 'start', label: `31/12/${year - 1}`, render: (r) => fmt(r.start) },
                  { key: 'end', label: `31/12/${year}`, render: (r) => fmt(r.end) },
                ]}
                rows={[
                  { k: 'Ações e ETFs (operações comuns)', start: data.loss_start.comum, end: data.loss_end.comum },
                  { k: 'FIIs', start: data.loss_start.fii, end: data.loss_end.fii },
                ]}
              />
              {data.darfs.length > 0 && (
                <>
                  <h4 className="rv-sub">DARFs do ano</h4>
                  <DataTable
                    columns={[
                      { key: 'month', label: 'Apuração', align: 'left', render: (d) => `${monthLabel(d.month)}/${year}` },
                      { key: 'code', label: 'Código', align: 'left' },
                      { key: 'label', label: 'Tipo', align: 'left' },
                      { key: 'due', label: 'Vencimento', render: (d) => fmtDateFull(d.due) },
                      { key: 'amount', label: 'Valor', render: (d) => fmt(d.amount) },
                    ]}
                    rows={data.darfs}
                    total={{ month: 'Total', amount: fmt(data.variable_tax_total) }}
                  />
                </>
              )}
              <Note>
                Ações e ETFs pagam 15% e compensam prejuízo entre si; FIIs pagam 20% e só compensam com FIIs. Ações com
                até R$ 20 mil vendidos no mês têm lucro isento (ETFs não). Cripto: ganho isento até R$ 35 mil vendidos no
                mês; acima disso, 15% via GCAP, sem compensar prejuízo. Prejuízo não prescreve e vem dos anos anteriores
                lançados no app. DARF abaixo de R$ 10 soma no mês seguinte; vence no último dia útil do mês seguinte.
              </Note>
            </Section>

            {data.foreign.length > 0 && (
              <Section n="6b" title="Investimentos no exterior" aside="Lei 14.754/2023 · moeda original">
                <DataTable
                  columns={[
                    { key: 'asset', label: 'Ativo', align: 'left', render: (f) => <b>{f.asset}</b> },
                    { key: 'code', label: 'Grupo/Código', align: 'left', render: (f) => `${f.grupo}-${f.codigo}` },
                    { key: 'prev', label: `Custo 31/12/${year - 1}`, render: (f) => fmt(f.cost_prev, f.currency) },
                    { key: 'end', label: `Custo 31/12/${year}`, render: (f) => fmt(f.cost_end, f.currency) },
                    { key: 'gain', label: 'Lucro realizado', render: (f) => fmt(f.gain, f.currency) },
                    { key: 'div', label: 'Proventos', render: (f) => fmt(f.dividends, f.currency) },
                    {
                      key: 'tax',
                      label: '15% estimado',
                      render: (f) => fmt(Math.max(f.gain + f.dividends, 0) * 0.15, f.currency),
                    },
                  ]}
                  rows={data.foreign}
                />
                <Note>
                  Cada ativo vai em Bens e Direitos com a localização do país, o custo em reais e os campos de lucro e
                  rendimentos. Converta pela cotação do dólar do dia de cada compra, venda ou recebimento. O programa
                  calcula os 15% sobre lucros e proventos do ano (perdas do mesmo ano abatem ganhos) e desconta o imposto
                  retido lá fora (nos EUA, em geral 30% dos dividendos, o que costuma zerar o devido sobre eles).
                </Note>
              </Section>
            )}

            <Section n={7} title="Possíveis deduções" aside="exigem comprovante">
              <DataTable
                columns={[
                  { key: 'k', label: 'Despesa', align: 'left' },
                  { key: 'total', label: 'Lançado no app', render: (r) => fmt(r.total) },
                  { key: 'ded', label: 'Dedutível', render: (r) => r.ded },
                ]}
                rows={[
                  {
                    k: `Saúde (${data.deductions.health.items.map((i) => i.name).join(', ') || 'sem categorias'})`,
                    total: data.deductions.health.total,
                    ded: 'sem limite',
                  },
                  {
                    k: `Educação (${data.deductions.education.items.map((i) => i.name).join(', ') || 'sem categorias'})`,
                    total: data.deductions.education.total,
                    ded:
                      data.deductions.education.limit != null
                        ? `até ${fmt(data.deductions.education.limit)} por pessoa`
                        : 'confira o limite do ano',
                  },
                ]}
              />
              <Note>
                Contamos as categorias de despesa com nome de saúde ou educação. Só vale o que tiver recibo ou nota com
                CPF/CNPJ do prestador. Dependentes, previdência privada (PGBL) e pensão não são acompanhados pelo app.
              </Note>
            </Section>

            <Section n={8} title="Entradas lançadas no ano" aside="referência, não é a ficha de rendimentos">
              <DataTable
                columns={[
                  { key: 'name', label: 'Categoria', align: 'left' },
                  { key: 'total', label: 'Total', render: (r) => fmt(r.total) },
                ]}
                rows={data.received_by_category}
                total={{ name: 'Total', total: fmt(data.received_total) }}
                empty="Nenhuma entrada lançada no ano."
              />
              <Note>
                Salário e outros rendimentos tributáveis devem ser declarados conforme o informe da fonte pagadora
                (empresa, INSS, banco).
              </Note>
            </Section>

            <Section n={9} title="Simulação do preenchimento" aside="na ordem das fichas do programa">
              {data.filing.length ? (
                <ol className="rv-steps">
                  {data.filing.map((f, i) => (
                    <li key={i}>
                      <div className="rv-step-h">
                        <b>{f.sheet}</b> · {f.where}
                      </div>
                      <dl>
                        {f.fields.map(([k, v]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                      </dl>
                      {f.note && <small>{f.note}</small>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rv-empty">Nada a preencher com os dados do app para este ano.</p>
              )}
            </Section>

            <Section n={10} title="Verificações" aside={problems.length ? `${problems.length} ponto(s) para conferir` : 'tudo certo'}>
              <ul className="rv-check">
                {data.checks.map((c) => (
                  <li key={c.text} className={c.ok ? 'no' : 'hit'}>
                    <b>{c.ok ? 'OK' : 'Conferir'}</b>
                    <span>
                      {c.area}
                      <small>{c.text}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </Section>

            <Section n={11} title="Avisos e fontes">
              <ul className="rv-list">
                {data.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p className="rv-src">
                Fontes:{' '}
                {data.sources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && ' · '}
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer">
                        {s.label}
                      </a>
                    ) : (
                      s.label
                    )}
                  </span>
                ))}
              </p>
            </Section>
          </>
        )}
      </ReportState>
    </ReportShell>
  );
}
