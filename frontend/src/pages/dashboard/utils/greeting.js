// Textos do topo do Dashboard: saudação pela hora e a data de hoje por extenso.
// Usado por: pages/dashboard/components/DashboardHeader.jsx

import { monthLabelFull } from '../../../shared/utils/format';

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** "Boa tarde, Ana" */
export function greeting(name) {
  const hour = new Date().getHours();
  const period = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = name?.trim().split(/\s+/)[0];
  return firstName ? `${period}, ${firstName}` : period;
}

/** "Quarta, 9 de dezembro" */
export function dateLine() {
  const now = new Date();
  return `${WEEKDAYS[now.getDay()]}, ${now.getDate()} de ${monthLabelFull(now.getMonth() + 1).toLowerCase()}`;
}
