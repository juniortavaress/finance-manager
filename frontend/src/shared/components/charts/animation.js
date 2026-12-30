// Animação padrão das séries dos gráficos Recharts (linhas que se desenham, barras que crescem).
// Usado por:
//   - pages/dashboard/components/LeftoverHistoryCard.jsx
//   - pages/dashboard/components/PaceCard.jsx
//   - pages/dashboard/components/YearPaceCard.jsx
//   - pages/investments/portfolio/components/EvolutionCard.jsx
//   - shared/components/charts/ColumnChart.jsx
//   - shared/ui/modals/investments/InvestmentEvolutionChart.jsx

import { prefersReducedMotion } from '../../hooks/useReducedMotion';

/** Props de animação para <Line>, <Area> e <Bar>; desligada para quem pede menos movimento. */
export function seriesAnimation(delay = 0) {
  return {
    isAnimationActive: !prefersReducedMotion(),
    animationBegin: delay,
    animationDuration: 900,
    animationEasing: 'ease-out',
  };
}
