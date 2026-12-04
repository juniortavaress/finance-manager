// Número que anima de um valor ao outro (contagem) nos cards do dashboard.
// Usado por: pages/dashboard/Dashboard.jsx

import { useCountUp } from '../hooks/useCountUp';
import { fmt } from '../../../shared/utils/format';

export default function AnimatedNumber({ value }) {
  const animated = useCountUp(value);
  return fmt(animated);
}
