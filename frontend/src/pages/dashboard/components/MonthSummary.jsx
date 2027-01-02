// Resumo do mês no Dashboard: entrou, saiu e sobra, com o previsto nas barras; cada linha abre o detalhe.
// Usado por: pages/dashboard/components/MonthView.jsx

import { fmt, monthLabel, monthLabelFull } from '../../../shared/utils/format';
import { incomeShareText, pctText } from '../utils/insights';
import SummaryCard from './SummaryCard';

export default function MonthSummary({ year, month, insights, loading, onOpen }) {
  const data = loading || !insights ? null : insights;
  const closed = data ? !data.period.is_current : false;
  const income = data?.income ?? 0;
  const spent = data?.spent ?? 0;
  const projectedIncome = closed ? income : (data?.projected_income ?? 0);
  const projectedSpent = closed ? spent : (data?.projected_spent ?? 0);
  const leftover = closed ? income - spent : (data?.leftover_forecast ?? 0);
  const change = data?.income_previous ? ((income - data.income_previous) / data.income_previous) * 100 : null;

  // O ano so' entra no titulo quando nao e' o atual (o botao do periodo e' so' um icone).
  const title = year === new Date().getFullYear() ? `Resumo de ${monthLabelFull(month).toLowerCase()}` : `Resumo de ${monthLabel(month).toLowerCase()} ${year}`;

  const rows = [
    {
      key: 'income', label: 'Entrou', value: income, tone: 'in', planned: closed ? 0 : data?.income_scheduled_total,
      detail: closed ? (change == null ? 'receitas do mês' : `${pctText(change)} que o mês anterior`) : `${fmt(projectedIncome)} previsto no mês`,
    },
    {
      key: 'expense', label: 'Saiu', value: spent, tone: 'out', planned: closed ? 0 : data?.scheduled_total,
      detail: closed ? (income > 0 ? `${Math.round((spent / income) * 100)}% da renda` : 'despesas do mês') : `${fmt(projectedSpent)} previsto no mês`,
    },
    { key: 'leftover', label: closed ? 'Sobrou' : 'Sobra', value: leftover, tone: 'left', detail: closed ? 'entrou menos o que saiu' : 'prevista para o fim do mês' },
  ];

  return (
    <SummaryCard
      title={title}
      note={incomeShareText(leftover, projectedIncome, closed)}
      rows={rows}
      // Contra a renda prevista; se o gasto passar dela, contra o gasto.
      scale={Math.max(projectedIncome, projectedSpent, 1)}
      loading={!data}
      onOpen={onOpen}
    />
  );
}
