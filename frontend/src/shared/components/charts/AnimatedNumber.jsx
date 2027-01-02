// Valor que corre até o número certo ao aparecer ou mudar (ex.: totais do mês, da carteira).
// Usado por:
//   - pages/dashboard/components/DashboardHeader.jsx
//   - pages/dashboard/components/SummaryCard.jsx
//   - pages/friends/overview/FriendsOverview.jsx
//   - pages/investments/portfolio/Portfolio.jsx

import { useCountUp } from '../../hooks/useCountUp';

/** `format` recebe o número (ex.: (v) => fmt(v)); o texto final é sempre o do valor exato. */
export default function AnimatedNumber({ value, format = (v) => v.toLocaleString('pt-BR'), duration, className = '' }) {
  const shown = useCountUp(value, duration);
  return <span className={`num-anim ${className}`.trim()}>{format(shown)}</span>;
}
