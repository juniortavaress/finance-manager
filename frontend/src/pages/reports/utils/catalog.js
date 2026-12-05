// Lista dos relatórios disponíveis (título, área, descrição e o que cada um inclui).
// Usado por:
//   - pages/reports/ReportView.jsx
//   - pages/reports/Reports.jsx

import { IconChart, IconBank, IconTrendUp, IconUsers, IconCoin } from '../../../shared/components/icons/index';

export const AREAS = [
  { key: 'all', label: 'Todos' },
  { key: 'daily', label: 'Dia a dia' },
  { key: 'invest', label: 'Investimentos' },
  { key: 'friends', label: 'Amigos' },
  { key: 'tax', label: 'Imposto de Renda' },
];

export const AREA_LABEL = { daily: 'Dia a dia', invest: 'Investimentos', friends: 'Amigos', tax: 'Imposto de Renda' };

// period: 'range' (de/até), 'year' (ano-base) ou 'none' (retrato de hoje).
export const REPORTS = [
  {
    id: 'visao-geral',
    title: 'Visão geral financeira',
    area: 'daily',
    icon: IconChart,
    color: '#0F5C5C',
    period: 'range',
    description: 'Para onde foi o dinheiro no período: entradas, saídas, categorias e evolução mês a mês.',
    includes: [
      'Entradas, saídas e saldo, com comparação ao período anterior',
      'Gastos e receitas por categoria',
      'Evolução mensal e maiores despesas',
      'Saldo das contas hoje',
    ],
  },
  {
    id: 'extrato',
    title: 'Extrato e cartões',
    area: 'daily',
    icon: IconBank,
    color: '#1C2B29',
    period: 'range',
    description: 'Todos os lançamentos do período em ordem, o movimento de cada conta e as faturas dos cartões.',
    includes: [
      'Lançamentos confirmados, com categoria e conta',
      'Entradas e saídas por conta',
      'Faturas de cartão: total, pago e vencimento',
    ],
  },
  {
    id: 'carteira',
    title: 'Carteira de investimentos',
    area: 'invest',
    icon: IconTrendUp,
    color: '#C0912F',
    period: 'range',
    description: 'Posição atual, alocação, compras e vendas e proventos recebidos no período.',
    includes: [
      'Valor investido, valor atual e resultado',
      'Alocação por tipo de ativo e posição por ativo',
      'Compras e vendas do período',
      'Proventos por mês e por ativo',
    ],
  },
  {
    id: 'amigos',
    title: 'Amigos e grupos',
    area: 'friends',
    icon: IconUsers,
    color: '#A6432C',
    period: 'none',
    description: 'Quem deve a você, a quem você deve e o saldo de cada grupo, para acertar as contas.',
    includes: [
      'Saldo com cada amigo, separado por grupo',
      'Saldo de cada grupo e total gasto',
      'Total a receber e a pagar',
    ],
  },
  {
    id: 'imposto-de-renda',
    title: 'Apoio ao Imposto de Renda',
    area: 'tax',
    icon: IconCoin,
    color: '#0F5C5C',
    period: 'year',
    description: 'Monta, para o ano-base, o que preencher em Bens e Direitos, Rendimentos e Renda Variável.',
    includes: [
      'Bens e Direitos em 31/12 com a discriminação pronta',
      'Rendimentos isentos e de tributação exclusiva, com código',
      'Renda variável mês a mês: isenção e imposto estimado',
      'Saldos em conta e possíveis deduções (saúde e educação)',
    ],
  },
];

export const reportById = (id) => REPORTS.find((r) => r.id === id);
