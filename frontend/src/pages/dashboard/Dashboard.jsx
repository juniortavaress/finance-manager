// Página Dashboard (/): topo com a saudação e o período; embaixo, a visão do mês ou do ano.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useCallback, useState } from 'react';
import { useCategories } from '../../shared/hooks/resources/useCategories';
import DashboardHeader from './components/DashboardHeader';
import PeriodButton from './components/PeriodButton';
import MonthView from './components/MonthView';
import YearView from './components/YearView';

function todayPeriod() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export default function Dashboard() {
  const { categories: allCategories } = useCategories();
  const categoryById = useCallback((id) => allCategories.find((c) => c.id === id), [allCategories]);
  const [period, setPeriod] = useState(todayPeriod());
  const [mode, setMode] = useState('month');

  // O ano atual so' vai ate o mes de hoje.
  function selectPeriod(year, month) {
    const now = todayPeriod();
    setPeriod({ year, month: year === now.year ? Math.min(month, now.month) : month });
  }

  function openMonth(year, month) {
    selectPeriod(year, month);
    setMode('month');
  }

  function openYear(year) {
    selectPeriod(year, period.month);
    setMode('year');
  }

  return (
    <div className="screen active dash-page">
      <DashboardHeader>
        <PeriodButton mode={mode} period={period} today={todayPeriod()} onSelectMonth={openMonth} onSelectYear={openYear} />
      </DashboardHeader>

      {mode === 'year' ? (
        <YearView year={period.year} categoryById={categoryById} onOpenMonth={(month) => openMonth(period.year, month)} />
      ) : (
        <MonthView year={period.year} month={period.month} categoryById={categoryById} />
      )}
    </div>
  );
}
