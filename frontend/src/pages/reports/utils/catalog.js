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
    description: 'Para onde foi o dinheiro no período: entradas, saídas, investimentos e evolução mês a mês.',
    includes: [
      'Entradas, saídas, saldo e quanto foi investido no período',
      'Gastos por categoria e aportes; receitas e proventos por categoria',
      'Evolução mensal com o investido e maiores despesas',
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
    description: 'Lançamentos do período separados por banco e conta, o movimento de cada conta e as faturas dos cartões.',
    includes: [
      'Lançamentos confirmados por banco e conta, com categoria',
      'Entradas e saídas por conta (sem contas de investimento)',
      'Faturas de cartão: total, pago, diferença e vencimento',
    ],
  },
  {
    id: 'carteira',
    title: 'Carteira de investimentos',
    area: 'invest',
    icon: IconTrendUp,
    color: '#C0912F',
    period: 'range',
    description: 'Posição no fim do período, alocação, compras e vendas e proventos, separados por corretora.',
    includes: [
      'Valor investido, valor e resultado na data final do período',
      'Alocação por tipo e por corretora; posição por ativo',
      'Compras e vendas do período, por corretora',
      'Proventos por mês, por ativo e por corretora',
    ],
  },
  {
    id: 'amigos',
    title: 'Amigos e grupos',
    area: 'friends',
    icon: IconUsers,
    color: '#A6432C',
    period: 'none',
    description: 'Fechamento de um grupo para mandar no fim da viagem: quem paga quem e todas as despesas.',
    includes: [
      'Quem paga quem para zerar o grupo',
      'Resumo por pessoa: pagou, consumiu, acertos e saldo',
      'Todas as despesas com a divisão, e os acertos feitos',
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
      'Renda variável mês a mês, prejuízo a compensar e DARFs',
      'Exterior (Lei 14.754), simulação do preenchimento e verificações',
    ],
  },
];

export const reportById = (id) => REPORTS.find((r) => r.id === id);
