// Testes de tudo que fica em pages/: telas e funcoes de cada tela.

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, onTestFinished, test, vi } from 'vitest';
import { mockApi, renderApp, USER } from '../../test/helpers';
import ProtectedRoute from '../shared/components/layout/ProtectedRoute';
import Login from '../pages/auth/login/Login';
import Register from '../pages/auth/register/Register';
import Dashboard from '../pages/dashboard/Dashboard';
import Accounts from '../pages/accounts-and-banks/Accounts';
import RecurringTransactions from '../pages/recurring-transactions/RecurringTransactions';
import Installments from '../pages/installment-purchases/Installments';
import Portfolio from '../pages/investments/portfolio/Portfolio';
import Movements from '../pages/investments/movements/Movements';
import Dividends from '../pages/investments/dividends/Dividends';
import Reports from '../pages/reports/Reports';
import Settings from '../pages/settings/Settings';
import FriendsOverview from '../pages/friends/overview/FriendsOverview';
import FriendDetail from '../pages/friends/friend-detail/FriendDetail';
import GroupDetail from '../pages/friends/group-detail/GroupDetail';
import BankRedirect from '../pages/accounts-and-banks/BankRedirect';
import assert from 'node:assert/strict';
import { incomeShareText, monthFacts, savingsRate, yearFacts, yearTotals } from '../pages/dashboard/utils/insights.js';
import { buildPeriods, chartMonths } from '../pages/investments/movements/utils/periods.js';
import { accumulate, EVOLUTION_PERIODS, monthlyReturns, returnsSeries } from '../pages/investments/portfolio/utils/portfolioReturns.js';

const fail = (status, error, code) => new Response(JSON.stringify({ error, code }), { status });

const BANK = { id: 'b1', name: 'Nubank', color_hex: '#820ad1', logo_url: null, archived: false };
const ACCOUNT = {
  id: 'a1', bank_id: 'b1', type: 'checking', name: 'Conta corrente', currency: 'BRL',
  balance: 1500, opening_balance: 1000, opening_balance_date: '2026-01-01', archived: false,
};
const CATEGORY = { id: 'c1', user_id: 'u1', name: 'Moradia', icon: 'home', color_hex: '#336699', kind: 'expense', archived: false };

describe('Login', () => {
  it('signs in with the trimmed e-mail and goes to the home page', async () => {
    const calls = mockApi({ 'POST auth/login': { user: USER } }, { user: null });
    renderApp(<Login />, { path: '/login', route: '/login' });
    await userEvent.type(await screen.findByLabelText('Email'), '  ana@example.com ');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('página inicial')).toBeInTheDocument();
    expect(calls.find((c) => c.path === 'auth/login').body).toEqual({ email: 'ana@example.com', password: 'segredo123' });
  });

  it('shows the server message for a wrong password and stays on the page', async () => {
    mockApi({ 'POST auth/login': fail(401, 'Email ou senha incorretos') }, { user: null });
    renderApp(<Login />, { path: '/login', route: '/login' });
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'errada');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Email ou senha incorretos')).toBeInTheDocument();
    expect(screen.queryByText('página inicial')).toBeNull();
  });

  it('asks to confirm the e-mail when the account is not verified yet', async () => {
    mockApi({ 'POST auth/login': fail(403, 'Confirme seu e-mail', 'email_not_verified') }, { user: null });
    renderApp(<Login />, { path: '/login', route: '/login' });
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Confira seu e-mail')).toBeInTheDocument();
  });

  it('remembers the e-mail when asked to', async () => {
    mockApi({ 'POST auth/login': { user: USER } }, { user: null });
    renderApp(<Login />, { path: '/login', route: '/login' });
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByLabelText('Lembrar meu email'));
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByText('página inicial');
    expect(localStorage.getItem('cofre_remembered_email')).toBe('ana@example.com');
  });
});

describe('Register', () => {
  const fill = async ({ confirm = 'segredo123' } = {}) => {
    await userEvent.type(await screen.findByLabelText('Nome'), ' Ana ');
    await userEvent.type(screen.getByLabelText('Email'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.type(screen.getByLabelText('Confirmar senha'), confirm);
    await userEvent.click(screen.getByRole('button', { name: /Criar conta/ }));
  };

  it('creates the account and asks to confirm the e-mail', async () => {
    const calls = mockApi({ 'POST auth/register': { ok: true } }, { user: null });
    renderApp(<Register />, { path: '/register', route: '/register' });
    await fill();
    expect(await screen.findByText('Confira seu e-mail')).toBeInTheDocument();
    expect(calls.find((c) => c.path === 'auth/register').body).toMatchObject({ name: 'Ana', email: 'ana@example.com', password: 'segredo123' });
  });

  it('does not send anything when the passwords differ', async () => {
    const calls = mockApi({ 'POST auth/register': { ok: true } }, { user: null });
    renderApp(<Register />, { path: '/register', route: '/register' });
    await fill({ confirm: 'outra-senha' });
    expect(screen.queryByText('Confira seu e-mail')).toBeNull();
    expect(calls.some((c) => c.path === 'auth/register')).toBe(false);
  });
});

describe('Protected pages', () => {
  it('send visitors to the login page', async () => {
    mockApi({}, { user: null });
    renderApp(<ProtectedRoute><p>área logada</p></ProtectedRoute>);
    expect(await screen.findByText('página de login')).toBeInTheDocument();
    expect(screen.queryByText('área logada')).toBeNull();
  });

  it('show the page to a logged-in user', async () => {
    mockApi();
    renderApp(<ProtectedRoute><p>área logada</p></ProtectedRoute>);
    expect(await screen.findByText('área logada')).toBeInTheDocument();
  });
});

describe('Dashboard', () => {
  it('greets the user by the first name and shows the month summary', async () => {
    mockApi();
    renderApp(<Dashboard />);
    expect(await screen.findByRole('heading', { name: /Ana/ })).toBeInTheDocument();
    expect(screen.getByText('Saldo atual')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Sobra/ })).toBeInTheDocument();
  });

  it('adds up the balance of the banks and opens it by bank', async () => {
    // Sem animacao: o saldo ja' aparece no valor final.
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: query.includes('reduced-motion'), media: query, addEventListener() {}, removeEventListener() {},
    }));
    onTestFinished(() => matchMedia.mockRestore());
    const bank = (id, name, balance) => ({ bank: { ...BANK, id, name }, balance_brl: balance, balances: [{ currency: 'BRL', balance }] });
    mockApi({ 'GET dashboard/balance-by-bank': { banks: [bank('b1', 'Nubank', 1000), bank('b2', 'Inter', 250.5)] } });
    renderApp(<Dashboard />);
    await userEvent.click(await screen.findByText('R$ 1.250,50'));
    expect(await screen.findByText('Inter')).toBeInTheDocument();
  });

  it('picks another month in the period panel and does not offer the future', async () => {
    const year = new Date().getFullYear();
    const calls = mockApi();
    renderApp(<Dashboard />);
    await userEvent.click(await screen.findByRole('button', { name: /^Trocar período/ }));
    expect(screen.getByRole('button', { name: 'Próximo ano' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Ano anterior' }));
    await userEvent.click(screen.getByRole('button', { name: `Março de ${year - 1}` }));
    expect(screen.queryByRole('group', { name: 'Escolher período' })).toBeNull();
    expect(screen.getByRole('heading', { name: `Resumo de mar ${year - 1}` })).toBeInTheDocument();
    expect(calls.some((c) => c.path === 'dashboard/insights' && c.query === `year=${year - 1}&month=3`)).toBe(true);
  });

  it('switches to the year and opens a month from it', async () => {
    const year = new Date().getFullYear();
    const months = [{ year, month: 1, income: 1000, expense: 600, invested: 300 }];
    const calls = mockApi({
      'GET dashboard/insights/year': {
        year, is_current: true, months, previous: { income: 800, expense: 600, invested: 0 }, previous_months: [], categories: [],
      },
    });
    renderApp(<Dashboard />);
    await userEvent.click(await screen.findByRole('button', { name: /^Trocar período/ }));
    await userEvent.click(screen.getByRole('button', { name: `Ver o ano de ${year}` }));
    expect(await screen.findByText('sobrou 10% da renda')).toBeInTheDocument();
    expect(screen.getByText(`+25% que ${year - 1}`)).toBeInTheDocument();
    // O detalhe repete a comparacao: no celular ela so' aparece nele.
    await userEvent.click(screen.getByRole('button', { name: /^Entrou/ }));
    expect(screen.getByText(`Mesmo período de ${year - 1}`).nextSibling).toHaveTextContent('R$ 800,00');
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Abrir Janeiro' }));
    expect(screen.getByText('Saldo atual')).toBeInTheDocument();
    expect(calls.some((c) => c.path === 'dashboard/insights' && c.query === `year=${year}&month=1`)).toBe(true);
  });
});

describe('Accounts', () => {
  it('shows an empty state when there is no bank yet', async () => {
    mockApi({ 'GET banks': { banks: [] }, 'GET accounts': { accounts: [] } });
    renderApp(<Accounts />);
    expect(await screen.findByText('Nenhum banco cadastrado ainda')).toBeInTheDocument();
  });

  it('lists the banks and accounts with their balance', async () => {
    mockApi({ 'GET banks': { banks: [BANK] }, 'GET accounts': { accounts: [ACCOUNT] }, 'GET categories': { categories: [CATEGORY] } });
    renderApp(<Accounts />);
    expect((await screen.findAllByLabelText('Nubank')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Conta corrente').length).toBeGreaterThan(0);
    expect(screen.getAllByText('R$ 1.500,00').length).toBeGreaterThan(0);
    expect(screen.queryByText('Nenhum banco cadastrado ainda')).toBeNull();
  });

  it('shows the year month by month and goes back to the chosen month', async () => {
    const year = new Date().getFullYear();
    mockApi({
      'GET banks': { banks: [BANK] },
      'GET accounts': { accounts: [ACCOUNT] },
      'GET categories': { categories: [CATEGORY] },
      'GET accounts/yearly': {
        year, currency: 'BRL', opening: 1000,
        months: [{ month: 1, income: 900, expense: 300, invested: 100, transfers: 0, net: 500, balance: 1500 }],
      },
    });
    renderApp(<Accounts />);
    await userEvent.click(await screen.findByRole('button', { name: 'Ano' }));
    expect(await screen.findByText(`Entrou em ${year}`)).toBeInTheDocument();
    expect(screen.getByText('entrou R$ 900,00 · saiu R$ 300,00 · investiu R$ 100,00')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Janeiro'));
    expect(screen.getByText(`Janeiro ${year}`)).toBeInTheDocument();
    expect(screen.queryByText(`Entrou em ${year}`)).toBeNull();
  });

  it('pays an invoice that has not closed yet and zeroes the card', async () => {
    const card = { ...ACCOUNT, id: 'a2', type: 'credit_card', name: 'Cartão', balance: 0, credit_card: { id: 'cc1', closing_day: 28, due_day: 5 } };
    let invoice = {
      id: 'i1', credit_card_id: 'cc1', reference_month: '2999-01-01', closing_date: '2999-01-28', due_date: '2999-02-05',
      total_amount: 200, paid_amount: 0, outstanding_amount: 200, status: 'open', transactions: [],
    };
    const calls = mockApi({
      'GET banks': { banks: [BANK] },
      'GET accounts': { accounts: [ACCOUNT, card] },
      'GET categories': { categories: [CATEGORY] },
      'GET credit-cards/cc1/invoices': () => ({ invoices: [invoice] }),
      'GET credit-cards/cc1/invoices/i1': () => ({ invoice }),
      'POST credit-cards/cc1/invoices/i1/pay': () => {
        invoice = { ...invoice, paid_amount: 200, outstanding_amount: 0, status: 'paid' };
        return { invoice };
      },
    });
    renderApp(<Accounts />, { path: '/contas?banco=b1&tab=cartao' });
    await userEvent.click(await screen.findByText('Pagar fatura'));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    expect(await screen.findByText('R$ 200,00 já pago')).toBeInTheDocument();
    expect(screen.queryByText('Pagar fatura')).toBeNull();
    expect(calls.find((c) => c.path.endsWith('/pay')).body).toEqual({ account_id: 'a1' });
  });
});

describe('Recurring transactions', () => {
  it('shows an empty state when nothing is registered', async () => {
    mockApi({ 'GET recurring': { recurring_transactions: [] } });
    renderApp(<RecurringTransactions />);
    expect(await screen.findByText('Nenhuma cobrança a pagar cadastrada.')).toBeInTheDocument();
  });

  it('lists a bill to pay with its value', async () => {
    const rent = {
      id: 'r1', account_id: 'a1', category_id: 'c1', description: 'Aluguel', amount: 1200, type: 'expense',
      payment_method: 'pix', frequency: 'monthly', day_of_month: 10, start_date: '2026-01-10', end_date: null,
      auto_confirm: false, next_run_date: '2027-01-10', active: true, auto_debit: false,
      current_due_date: '2026-12-10', paid_at: null, last_transaction_id: null, category: CATEGORY, account: ACCOUNT,
    };
    mockApi({
      'GET recurring': { recurring_transactions: [rent] }, 'GET accounts': { accounts: [ACCOUNT] },
      'GET banks': { banks: [BANK] }, 'GET categories': { categories: [CATEGORY] },
    });
    renderApp(<RecurringTransactions />);
    expect((await screen.findAllByText('Aluguel')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1\.200,00/).length).toBeGreaterThan(0);
  });
});

describe('Installments', () => {
  it('shows an empty state when there is no active installment plan', async () => {
    mockApi({ 'GET installments': { installment_plans: [] } });
    renderApp(<Installments />);
    expect(await screen.findByText('Nenhum parcelamento ativo')).toBeInTheDocument();
  });
});

describe('Investments', () => {
  it('portfolio opens with zeroed totals', async () => {
    mockApi();
    renderApp(<Portfolio />);
    expect(await screen.findByRole('heading', { name: 'Carteira' })).toBeInTheDocument();
    expect(screen.getAllByText('Patrimônio').length).toBeGreaterThan(0);
  });

  it('updates the cards when a manual value is edited, refetching only the evolution', async () => {
    // Sem animacao: o relogio do requestAnimationFrame do jsdom nao bate com o performance.now.
    const realMatchMedia = window.matchMedia;
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ ...realMatchMedia(q), matches: q.includes('reduced-motion') }));
    onTestFinished(() => spy.mockRestore());
    const asset = {
      id: 'as1', investment_account_id: 'ia1', type: 'renda_fixa', code: null, name: 'Tesouro IPCA', currency: 'USD',
      fixed_income_type: 'ipca', price_auto_updated: false, bank_id: 'b1',
      position: { quantity: 2, avg_unit_price: 500, invested_amount: 1000, current_amount: 1000, dividends_total: 0, total_return_pct: 0 },
    };
    let failNext = true;
    const calls = mockApi({
      'GET banks': { banks: [BANK] },
      'GET accounts': { accounts: [{ ...ACCOUNT, type: 'investment', currency: 'USD', investment_account: { id: 'ia1' } }] },
      'GET investments/assets': { assets: [asset], archived_assets: [] },
      'GET investments/summary': {
        assets: [{ ...asset, position: { ...asset.position, invested_amount: 5000, current_amount: 5000, invested_amount_original: 1000, current_amount_original: 1000 } }],
        unallocated_by_bank: [], invested_by_bank: [], total_invested: 5000, total_unallocated: 0, fx_rates: { USD: 5 },
      },
      'GET investments/profit-evolution': { evolution: [] },
      'PATCH investments/assets/as1': () => {
        if (!failNext) return { asset };
        failNext = false;
        return fail(500, 'falhou');
      },
    });
    renderApp(<Portfolio />);
    const card = (label) => screen.getAllByText(label).map((el) => el.closest('.stat-card')).find(Boolean);
    await waitFor(() => expect(card('Patrimônio')).toHaveTextContent('5.000,00'));

    await userEvent.click(await screen.findByTitle(/Valor informado por você/));
    const input = document.querySelector('.iv-desktop input');
    await userEvent.clear(input);
    await userEvent.type(input, '120000');
    const before = calls.length;
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('falhou')).toBeInTheDocument();
    await waitFor(() => expect(input).toBeEnabled());
    await userEvent.type(input, '{Enter}');

    await waitFor(() => expect(card('Patrimônio')).toHaveTextContent('6.000,00'));
    await waitFor(() => expect(card('Lucro')).toHaveTextContent('1.000,00'));
    const gets = calls.slice(before).filter((c) => c.method === 'GET').map((c) => c.path);
    expect(gets).toEqual(['investments/profit-evolution']);
  });

  it('movements show the summary of the year', async () => {
    mockApi();
    renderApp(<Movements />);
    expect(await screen.findByRole('heading', { name: 'Movimentações' })).toBeInTheDocument();
    expect(screen.getByText(`Investido em ${new Date().getFullYear()}`)).toBeInTheDocument();
  });

  it('dividends show what was received', async () => {
    mockApi();
    renderApp(<Dividends />);
    expect(await screen.findByRole('heading', { name: 'Dividendos & Proventos' })).toBeInTheDocument();
    expect(screen.getByText(`Recebido em ${new Date().getFullYear()}`)).toBeInTheDocument();
  });
});

describe('Friends', () => {
  it('says everything is settled when nobody owes anything', async () => {
    mockApi();
    renderApp(<FriendsOverview />);
    expect(await screen.findByText(/Ninguém deve nada/)).toBeInTheDocument();
  });
});

// Mostra para onde a tela navegou (endereco + busca).
function Where() {
  const { pathname, search } = useLocation();
  return <p>em {pathname + search}</p>;
}

const FRIEND = { id: 'f1', name: 'Bruno Lima', email: 'bruno@example.com', auto_remind: false, is_placeholder: false };
const GROUP = {
  id: 'g1', name: 'Viagem', icon: '🏖️', color_hex: '#0F5C5C', currency: 'BRL', created_at: '2026-03-01T10:00:00',
  created_by: 'u1', archived: false, simplify_debts: false, invite_token: null,
  members: [{ user_id: 'u1', balance: 0, user: { id: 'u1', name: 'Ana Teste' } }],
  shared_expenses: [], settlements: [], original_debts: [],
};
const friendApi = (extra = {}) => ({
  'GET friends': { friends: [FRIEND] },
  'GET friends/f1/history': { history: [] },
  'GET friends/f1/balance': { total: 0, breakdown: [], balances: {} },
  'GET groups': { groups: [] },
  'GET accounts': { accounts: [] },
  'GET categories': { categories: [] },
  ...extra,
});

describe('Friend detail', () => {
  it('shows the friend, settled up, with no shared balance', async () => {
    mockApi(friendApi());
    renderApp(<FriendDetail />, { path: '/amigos/f1', route: '/amigos/:friendUserId' });
    expect(await screen.findByRole('heading', { name: 'Bruno Lima' })).toBeInTheDocument();
    expect(screen.getByText('bruno@example.com')).toBeInTheDocument();
    expect(screen.getByText('nada pendente entre vocês')).toBeInTheDocument();
    expect(screen.getByText('Nada por aqui ainda')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Saldos' }));
    expect(screen.getByText('Nenhum saldo em comum')).toBeInTheDocument();
  });

  it('says the friend was not found when they are not in the list', async () => {
    mockApi(friendApi({ 'GET friends': { friends: [] } }));
    renderApp(<FriendDetail />, { path: '/amigos/f1', route: '/amigos/:friendUserId' });
    expect(await screen.findByText('Amigo não encontrado.')).toBeInTheDocument();
  });
});

describe('Group detail', () => {
  const groupRoutes = (
    <Routes>
      <Route path="grupos/:groupId" element={<GroupDetail />} />
      <Route index element={<Where />} />
    </Routes>
  );
  const groupApi = (extra = {}) => ({
    'GET groups/g1': { group: GROUP },
    'GET friends': { friends: [] },
    'GET accounts': { accounts: [] },
    'GET categories': { categories: [] },
    ...extra,
  });

  it('shows the group name and that everything is settled', async () => {
    mockApi(groupApi());
    renderApp(groupRoutes, { path: '/amigos/grupos/g1', route: '/amigos/*' });
    expect(await screen.findByRole('heading', { name: 'Viagem' })).toBeInTheDocument();
    expect(screen.getByText('tudo acertado')).toBeInTheDocument();
    expect(screen.getByText(/0 despesas/)).toBeInTheDocument();
  });

  it('lets the admin delete a settled group and goes back to the groups tab', async () => {
    const calls = mockApi(groupApi({ 'DELETE groups/g1': null }));
    renderApp(groupRoutes, { path: '/amigos/grupos/g1', route: '/amigos/*' });
    await userEvent.click(await screen.findByRole('button', { name: 'Configurações' }));
    await userEvent.click(screen.getByText('Excluir grupo'));

    const confirm = screen.getByRole('heading', { name: 'Excluir grupo' }).closest('.modal-overlay');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Excluir' }));

    expect(await screen.findByText('em /amigos?aba=grupos')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE' && c.path === 'groups/g1')).toBeDefined();
  });
});

describe('Bank redirect', () => {
  const bankRoutes = (
    <Routes>
      <Route path=":bankId" element={<BankRedirect />} />
      <Route index element={<Where />} />
    </Routes>
  );

  it('sends the old bank address to the accounts page filtered by the bank', async () => {
    renderApp(bankRoutes, { path: '/contas/b1', route: '/contas/*' });
    expect(await screen.findByText('em /contas?banco=b1')).toBeInTheDocument();
  });

  it('keeps the tab from the old address', async () => {
    renderApp(bankRoutes, { path: '/contas/b1?tab=cartoes', route: '/contas/*' });
    expect(await screen.findByText('em /contas?banco=b1&tab=cartoes')).toBeInTheDocument();
  });
});

describe('Reports', () => {
  it('lists the reports that can be opened', async () => {
    mockApi();
    renderApp(<Reports />);
    expect(await screen.findByRole('heading', { name: 'Relatórios' })).toBeInTheDocument();
    expect(screen.getByText('Visão geral financeira')).toBeInTheDocument();
  });
});

describe('Settings', () => {
  it('shows the profile of the logged-in user', async () => {
    mockApi();
    renderApp(<Settings />);
    expect(await screen.findByRole('heading', { name: 'Configurações' })).toBeInTheDocument();
    const profile = document.querySelector('main') || document.body;
    await waitFor(() => expect(within(profile).getAllByText('ana@example.com').length).toBeGreaterThan(0));
  });
});

describe('dashboard: insights', () => {
  test('planned and previous month in the detail', () => {
    const base = { income: 1000, income_previous: 800, projected_income: 1500, spent: 300, projected_spent: 900, cumulative: { previous: [100, 600] } };
    const text = (facts) => facts.map((f) => `${f.label}: ${f.value}`);
    assert.deepEqual(text(monthFacts({ ...base, period: { is_current: true } }, 'expense')), ['Até hoje: R$ 300,00', 'Previsto no mês: R$ 900,00', 'Mês passado inteiro: R$ 600,00']);
    assert.deepEqual(text(monthFacts({ ...base, period: { is_current: false } }, 'income')), ['Total do mês: R$ 1.000,00', 'Mês anterior: R$ 800,00', 'Diferença: +25%']);
    // Gastar menos e' bom: verde.
    assert.equal(monthFacts({ ...base, period: { is_current: false } }, 'expense').at(-1).tone, 'pos');
    assert.deepEqual(yearFacts({ year: 2026, months: [], previous: null }, 'income'), []);
  });

  test('negative leftover names the reason', () => {
    assert.equal(incomeShareText(-50, 1000, true, 300), 'investiu mais do que sobrou');
    assert.equal(incomeShareText(-50, 1000, true), 'gasto maior que a renda');
    assert.equal(incomeShareText(670, 1000, false), 'sobra 67% da renda');
  });

  test('sobra sobre a renda', () => {
    assert.equal(savingsRate(1000, 790), 21);
    assert.equal(savingsRate(0, 10), null);
  });

  test('o que sobrou no ano desconta o investido', () => {
    const totals = yearTotals([
      { income: 1000, expense: 600, invested: 300 },
      { income: 500, expense: 700, invested: -100 },
    ]);
    assert.deepEqual(totals, { income: 1500, expense: 1300, invested: 200, leftover: 0 });
  });
});

describe('movements: periods', () => {
  const today = new Date(2026, 0, 15); // 15/01/2026
  const byKey = Object.fromEntries(buildPeriods(today).map((p) => [p.key, p]));

  test('mes passado em janeiro e dezembro do ano anterior', () => {
    assert.equal(byKey.lastMonth.monthly, '2025-12');
    assert.ok(byKey.lastMonth.contains('2025-12-31'));
    assert.ok(!byKey.lastMonth.contains('2026-01-02'));
    assert.equal(byKey.lastMonth.suffix, 'em dezembro');
  });

  test('anos e desde o inicio', () => {
    assert.ok(byKey.year.contains('2026-01-02'));
    assert.ok(byKey.lastYear.contains('2025-06-01'));
    assert.ok(!byKey.lastYear.contains('2026-06-01'));
    assert.ok(byKey.all.contains('2019-03-01'));
  });

  test('grafico de um ano tem 12 meses', () => {
    assert.equal(chartMonths(byKey.lastYear, [], today).length, 12);
  });

  test('desde o inicio vai do primeiro mes com operacao ate hoje', () => {
    const months = chartMonths(byKey.all, ['2025-11-20', '2025-12-01'], today);
    assert.deepEqual(
      months.map((m) => m.key),
      ['2025-11', '2025-12', '2026-01']
    );
  });
});

describe('portfolio: portfolioReturns', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

  test('aporte nao conta como ganho', () => {
    const evo = [
      { year: 2026, month: 1, current: 100, cash: 0, contributed: 100 },
      // aportou 100 e a carteira foi a 200: rendeu zero
      { year: 2026, month: 2, current: 200, cash: 0, contributed: 200 },
    ];
    assert.equal(monthlyReturns(evo)[0], null);
    close(monthlyReturns(evo)[1], 0);
  });

  test('rendimento sem aporte e com aporte no meio do mes', () => {
    const evo = [
      { year: 2026, month: 1, current: 1000, cash: 0, contributed: 1000 },
      { year: 2026, month: 2, current: 1010, cash: 0, contributed: 1000 },
      { year: 2026, month: 3, current: 1515, cash: 0, contributed: 1500 },
    ];
    const r = monthlyReturns(evo);
    close(r[1], 0.01);
    // (1515 - 1010 - 500) / (1010 + 250)
    close(r[2], 5 / 1260);
  });

  test('caixa entra no patrimonio', () => {
    const evo = [
      { year: 2026, month: 1, current: 900, cash: 100, contributed: 1000 },
      { year: 2026, month: 2, current: 920, cash: 100, contributed: 1000 },
    ];
    close(monthlyReturns(evo)[1], 0.02);
  });

  test('acumulado encadeia os meses', () => {
    const acc = accumulate([0.1, null, 0.1]);
    close(acc[0], 0.1);
    close(acc[1], 0.1);
    close(acc[2], 0.21);
  });

  test('serie do periodo comeca do zero e traz o CDI acumulado', () => {
    const evo = [
      { year: 2025, month: 12, current: 1000, cash: 0, contributed: 1000, cdi: 1 },
      { year: 2026, month: 1, current: 1010, cash: 0, contributed: 1000, cdi: 1 },
      { year: 2026, month: 2, current: 1030.2, cash: 0, contributed: 1000, cdi: 1 },
    ];
    const year = EVOLUTION_PERIODS.find((p) => p.key === 'year');
    const indices = year.months(evo, new Date(2026, 1, 10));
    assert.deepEqual(indices, [1, 2]);
    const series = returnsSeries(evo, indices);
    close(series[0].portfolio, 1);
    close(series[1].portfolio, 3.02);
    close(series[1].cdi, 2.01);
  });

  test('sem CDI no cache, a linha do CDI fica vazia', () => {
    const evo = [
      { year: 2026, month: 1, current: 100, cash: 0, contributed: 100, cdi: null },
      { year: 2026, month: 2, current: 101, cash: 0, contributed: 100, cdi: null },
    ];
    assert.equal(returnsSeries(evo, [0, 1])[1].cdi, null);
  });
});
