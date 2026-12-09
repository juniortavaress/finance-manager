// Formatação de valores em moeda e de datas/meses em pt-BR.
// Usado por: vários arquivos (54 no total)

import { currencySymbol, getDefaultCurrency } from './currency';
import { valuesHidden } from './privacy';

export function fmt(value, currency) {
  const v = Number(value) || 0;
  if (valuesHidden()) return `${currencySymbol(currency || getDefaultCurrency())} ••••`;
  const s = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const symbol = currencySymbol(currency || getDefaultCurrency());
  return (v < 0 ? `− ${symbol} ` : `${symbol} `) + s;
}

export function fmtCompact(value) {
  const v = Number(value) || 0;
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const MONTH_LABELS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export function monthLabel(month) {
  return MONTH_LABELS[month - 1];
}

const MONTH_LABELS_FULL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function monthLabelFull(month) {
  return MONTH_LABELS_FULL[month - 1];
}

export function fmtDateShort(isoDate) {
  const d = new Date(`${isoDate}T00:00:00`);
  const day = String(d.getDate()).padStart(2, '0');
  return `${day} ${monthLabel(d.getMonth() + 1).toLowerCase()}`;
}

export function fmtDateFull(isoDate) {
  const d = new Date(`${isoDate}T00:00:00`);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${d.getFullYear()}`;
}
