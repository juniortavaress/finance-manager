// Página Dashboard (/): topo com a saudação e o período; embaixo, a visão do mês ou do ano.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useCallback, useState } from 'react';
import { useAuth } from '../../shared/auth/AuthContext';
import { useCategories } from '../../shared/hooks/resources/useCategories';
import PeriodSelector from '../../shared/components/period/PeriodSelector';
import MonthView from './components/MonthView';
import YearView from './components/YearView';

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function todayPeriod() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

const pad = (n) => String(n).padStart(2, '0');
const monthKey = (p) => `${p.year}-${pad(p.month)}`;

// "Boa tarde, Ana"
function greeting(name) {
  const hour = new Date().getHours();
  const period = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = name?.trim().split(/\s+/)[0];
  return firstName ? `${period}, ${firstName}` : period;
}

// "Quarta, 9 de dezembro"
function dateLine() {
  const now = new Date();
  const weekday = WEEKDAYS[now.getDay()];
  return `${weekday[0].toUpperCase()}${weekday.slice(1)}, ${now.getDate()} de ${MONTHS[now.getMonth()]}`;
}

export default function Dashboard() {
  const { user } = useAuth();
  const { categories: allCategories } = useCategories();
  const categoryById = useCallback((id) => allCategories.find((c) => c.id === id), [allCategories]);
  const [period, setPeriod] = useState(todayPeriod());
  const [mode, setMode] = useState('month');

  // O ano atual so' vai ate o mes de hoje.
  function selectPeriod(year, month) {
    const now = todayPeriod();
    setPeriod({ year, month: year === now.year ? Math.min(month, now.month) : month });
  }

  function openMonth(month) {
    selectPeriod(period.year, month);
    setMode('month');
  }

  return (
    <div className="screen active dash-page">
      <div className="acct-topbar">
        <div className="dash-title">
          <p className="page-sub">{dateLine()}</p>
          <h1>{greeting(user?.name)}</h1>
        </div>
        <div className="acct-side">
          <PeriodSelector
            mode={mode}
            onModeChange={setMode}
            month={monthKey(period)}
            maxMonth={monthKey(todayPeriod())}
            onMonthChange={(ym) => selectPeriod(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))}
            year={period.year}
            onYearChange={(year) => selectPeriod(year, period.month)}
          />
        </div>
      </div>

      {mode === 'year' ? (
        <YearView year={period.year} categoryById={categoryById} onOpenMonth={openMonth} />
      ) : (
        <MonthView year={period.year} month={period.month} categoryById={categoryById} />
      )}
    </div>
  );
}
