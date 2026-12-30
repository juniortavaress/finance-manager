// Visão anual das abas de Contas & Bancos: totais do ano e a lista dos 12 meses (conta corrente, cartões e investimentos).
// Usado por: pages/accounts-and-banks/Accounts.jsx

import { accountsApi, dividendsApi, investmentsApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { fmt, monthLabelFull } from '../../../shared/utils/format';
import { yearInvestments } from '../../../shared/utils/yearInvestments';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import MonthRow from '../../../shared/components/lists/MonthRow';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { IconCard, IconSwap, IconTrendUp } from '../../../shared/components/icons/index';

const signed = (value, currency) => `${value > 0 ? '+ ' : ''}${fmt(value, currency)}`;

/** Faixa de totais, com o mesmo desenho da faixa "Investimentos" do Dashboard. */
function Totals({ items }) {
  return (
    <section className="card dv-card year-totals">
      <div className="dash-invest-grid">
        {items.map(({ label, value, detail, color }) => (
          <div className="dash-invest-item" key={label}>
            <span className="dash-invest-label">{label}</span>
            <span className="dash-invest-value num" style={color ? { color: `var(--${color})` } : undefined}>{value}</span>
            <span className="dash-invest-detail">{detail}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Empty({ icon, title, year }) {
  return (
    <div className="empty-card">
      <EmptyState icon={icon} title={title} subtitle={`Troque o ano para ver outros períodos além de ${year}.`} />
    </div>
  );
}

const countLabel = (n) => `${n} ${n === 1 ? 'mês' : 'meses'}`;

/** Conta corrente de um banco (`bankId`) ou de todos, somados em reais. */
export function CheckingYear({ year, bankId, refreshKey, onOpenMonth }) {
  const { data, initialLoading } = useFetch((signal) => accountsApi.yearly(year, bankId, signal), [year, bankId, refreshKey], {
    cacheKey: 'accounts.year',
  });
  if (initialLoading) return <Skeleton height={96} radius={10} />;
  if (!data) return null;

  const { months, currency, opening } = data;
  const money = (value) => fmt(value, currency);
  const sum = (key) => months.reduce((total, m) => total + m[key], 0);
  const active = months.some((m) => m.income || m.expense || m.invested || m.transfers);
  if (!active) return <Empty icon={IconSwap} title={`Nenhuma transação em ${year}`} year={year} />;

  const income = sum('income');
  const invested = sum('invested');
  const average = (value) => `média de ${money(value / months.length)} por mês`;
  const closed = months.length === 12 && year < new Date().getFullYear();

  return (
    <>
      <Totals
        items={[
          { label: `Entrou em ${year}`, value: money(income), detail: average(income), color: 'teal' },
          { label: `Saiu em ${year}`, value: money(sum('expense')), detail: average(sum('expense')), color: 'brick' },
          {
            label: `Investiu em ${year}`,
            value: money(invested),
            detail: income > 0 && invested > 0 ? `${Math.round((invested / income) * 100)}% do que entrou` : 'aportes menos resgates',
            color: 'gold',
          },
          { label: closed ? 'Saldo no fim do ano' : 'Saldo atual', value: money(months[months.length - 1].balance), detail: `começou o ano em ${money(opening)}` },
        ]}
      />
      <div className="card">
        <h3>
          {countLabel(months.length)}
          <span className="bank-head-extra">variação e saldo no fim de cada mês</span>
        </h3>
        {[...months].reverse().map((m) => (
          <MonthRow
            key={m.month}
            month={m.month}
            detail={[
              `entrou ${money(m.income)}`,
              `saiu ${money(m.expense)}`,
              m.invested > 0 && `investiu ${money(m.invested)}`,
              m.invested < 0 && `resgatou ${money(-m.invested)}`,
              // Entre contas do proprio usuario: explica a variacao que nao e' gasto nem receita.
              m.transfers !== 0 && `transferências ${signed(m.transfers, currency)}`,
            ].filter(Boolean).join(' · ')}
            value={signed(m.net, currency)}
            tone={m.net < 0 ? 'neg' : 'pos'}
            sub={`saldo ${money(m.balance)}`}
            onOpen={() => onOpenMonth(m.month)}
          />
        ))}
      </div>
    </>
  );
}

/** Faturas do ano. `cards`: [{ currency, invoices }]; `rates`: cotacao em reais das moedas, para somar cartoes diferentes. */
export function CardsYear({ year, cards, rates, loading, onOpenMonth }) {
  const single = cards.length === 1;
  const currency = single ? cards[0].currency : 'BRL';
  const rateOf = (cur) => (single || cur === 'BRL' ? 1 : rates[cur]);
  if (loading || cards.some((c) => !rateOf(c.currency))) return <Skeleton height={96} radius={10} />;

  const byMonth = new Map();
  cards.forEach((card) =>
    card.invoices
      .filter((inv) => Number(inv.reference_month.slice(0, 4)) === year && inv.total_amount > 0)
      .forEach((inv) => {
        const month = Number(inv.reference_month.slice(5, 7));
        const row = byMonth.get(month) || { month, total: 0, outstanding: 0 };
        row.total += inv.total_amount * rateOf(card.currency);
        row.outstanding += inv.outstanding_amount * rateOf(card.currency);
        byMonth.set(month, row);
      })
  );
  const months = [...byMonth.values()].sort((a, b) => a.month - b.month);
  if (months.length === 0) return <Empty icon={IconCard} title={`Nenhuma fatura em ${year}`} year={year} />;

  const money = (value) => fmt(value, currency);
  const total = months.reduce((sum, m) => sum + m.total, 0);
  const outstanding = months.reduce((sum, m) => sum + m.outstanding, 0);
  const biggest = months.reduce((best, m) => (m.total > best.total ? m : best));

  return (
    <>
      <Totals
        items={[
          { label: `Faturas de ${year}`, value: money(total), detail: `soma de ${countLabel(months.length)}`, color: 'brick' },
          { label: 'Média por mês', value: money(total / months.length), detail: 'dos meses com fatura' },
          { label: 'Maior mês', value: money(biggest.total), detail: monthLabelFull(biggest.month).toLowerCase() },
          { label: 'Falta pagar', value: money(outstanding), detail: outstanding > 0 ? 'nas faturas do ano' : 'tudo pago' },
        ]}
      />
      <div className="card">
        <h3>{countLabel(months.length)}</h3>
        {[...months].reverse().map((m) => (
          <MonthRow
            key={m.month}
            month={m.month}
            detail={m.outstanding > 0 ? `falta pagar ${money(m.outstanding)}` : 'paga'}
            value={money(m.total)}
            tone="neg"
            onOpen={() => onOpenMonth(m.month)}
          />
        ))}
      </div>
    </>
  );
}

/** Investimentos de um banco (`bankId`) ou de todos, sempre em reais. */
export function InvestmentsYear({ year, bankId, onOpenMonth }) {
  const { data: evolutionData, initialLoading } = useFetch(
    (signal) => investmentsApi.profitEvolution(bankId, signal),
    [bankId],
    { cacheKey: 'investments.profit' }
  );
  const { data: dividendsData } = useFetch((signal) => dividendsApi.summary({}, signal), [], { cacheKey: 'dash.dividends' });
  if (initialLoading) return <Skeleton height={96} radius={10} />;

  const dividends = (bankId ? dividendsData?.by_bank?.[bankId] : dividendsData)?.by_month || [];
  const data = yearInvestments(evolutionData?.evolution || [], dividends, year);
  if (!data) return <Empty icon={IconTrendUp} title={`Nenhum investimento em ${year}`} year={year} />;

  const money = (value) => fmt(value, 'BRL');
  const average = (value) => `média de ${money(value / data.months.length)} por mês`;

  return (
    <>
      <Totals
        items={[
          { label: `Aportou em ${year}`, value: money(data.contributed), detail: average(data.contributed), color: 'gold' },
          { label: `Dividendos em ${year}`, value: money(data.dividends), detail: average(data.dividends), color: 'teal' },
          { label: `Rendeu em ${year}`, value: signed(data.growth, 'BRL'), detail: 'valorização com os dividendos', color: data.growth < 0 ? 'brick' : 'teal' },
          { label: 'Patrimônio', value: money(data.end), detail: `começou o ano em ${money(data.start)}` },
        ]}
      />
      <div className="card">
        <h3>{countLabel(data.months.length)}</h3>
        {[...data.months].reverse().map((m) => (
          <MonthRow
            key={m.month}
            month={m.month}
            detail={`${m.contributed < 0 ? 'resgatou' : 'aportou'} ${money(Math.abs(m.contributed))} · dividendos ${money(m.dividends)}`}
            value={money(m.equity)}
            sub={`rendeu ${signed(m.growth, 'BRL')}`}
            onOpen={() => onOpenMonth(m.month)}
          />
        ))}
      </div>
    </>
  );
}
