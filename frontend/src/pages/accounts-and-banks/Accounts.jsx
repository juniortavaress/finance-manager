// Página Contas & Bancos (/contas): lista de bancos, contas, cartões e o detalhe de cada banco.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { creditCardsApi, investmentsApi, quotesApi } from '../../api/resources';
import { useFetch } from '../../shared/hooks/useFetch';
import { useAuth } from '../../shared/auth/AuthContext';
import { useBanks } from '../../shared/hooks/resources/useBanks';
import { useAccounts } from '../../shared/hooks/resources/useAccounts';
import { useCategories } from '../../shared/hooks/resources/useCategories';
import {
  checkingAccounts as filterChecking,
  creditCardAccounts as filterCreditCard,
  investmentAccounts as filterInvestment,
  sortBanks,
} from '../../shared/utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../shared/utils/categories';
import { splitTotals } from '../../shared/utils/currencyTotals';
import { fmt } from '../../shared/utils/format';
import { localIsoDate } from '../../shared/utils/date';
import { notifyDataChanged, onDataChanged } from '../../shared/utils/dataChanged';
import BankLogo from '../../shared/components/banks/BankLogo';
import { IconBank } from '../../shared/components/icons/index';
import BankCardTab from './components/bank-detail/BankCardTab';
import BankInvestmentsTab from './components/bank-detail/BankInvestmentsTab';
import BankTransactionsTab from './components/bank-detail/BankTransactionsTab';
import { usePageActions } from '../../shared/components/quick-actions/PageActions';
import PeriodSelector from '../../shared/components/period/PeriodSelector';
import PayInvoiceModal from '../../shared/ui/modals/invoices/PayInvoiceModal';
import TransactionModal from '../../shared/ui/modals/transactions/TransactionModal';
import Skeleton from '../../shared/components/feedback/Skeleton';
import BankConfigModal from '../../shared/ui/modals/accounts/BankConfigModal';
import BankStrip from '../../shared/components/banks/BankStrip';
import { AllCardsTab, AllCheckingTab } from './components/AllBanksTabs';
import { CardsYear, CheckingYear, InvestmentsYear } from './components/YearTabs';
import EmptyState from '../../shared/components/feedback/EmptyState';

const TAB_LABELS = { extrato: 'Conta corrente', cartao: 'Cartão · fatura', inv: 'Investimentos' };

function initialInvoiceIndex(invoices) {
  const today = localIsoDate();
  const closed = invoices.findIndex((inv) => inv.outstanding_amount > 0 && inv.closing_date < today);
  if (closed >= 0) return closed;
  const current = invoices.findIndex((inv) => inv.reference_month.slice(0, 7) === today.slice(0, 7));
  return current >= 0 ? current : 0;
}

// Sem mes escolhido, a fatura que pede atencao; com mes, a daquele mes.
function pickInvoice(invoices, month) {
  if (month) return invoices.find((inv) => inv.reference_month.startsWith(month)) || null;
  return invoices[initialInvoiceIndex(invoices)] || null;
}

// Total de valores em moedas diferentes. Com cotacao para todas as moedas
// estrangeiras, tudo vira real (PTAX do dia); sem ela, o total fica na primeira
// moeda e as outras aparecem a parte, em vez de somadas como se fossem iguais.
function convertible(entries, rates) {
  return entries.every((e) => e.currency === 'BRL' || rates?.[e.currency]);
}

function toBrl(entries, rates) {
  return entries.reduce((sum, e) => sum + (e.currency === 'BRL' ? e.value : e.value * rates[e.currency]), 0);
}

function totalsText(entries, rates, defaultSub) {
  const totals = new Map();
  entries.forEach(({ currency, value }) => totals.set(currency, (totals.get(currency) || 0) + value));
  const parts = [...totals].sort(([a], [b]) => (b === 'BRL') - (a === 'BRL')).map(([currency, value]) => fmt(value, currency));
  if (convertible(entries, rates)) {
    // Os valores de cada moeda ficam embaixo do total em real.
    return { main: fmt(toBrl(entries, rates), 'BRL'), sub: parts.length > 1 ? parts.join(' + ') : defaultSub };
  }
  return { main: parts[0], sub: parts.length > 1 ? `+ ${parts.slice(1).join(' + ')}` : defaultSub };
}

function fmtDay(isoDate) {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
}

export default function Accounts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const primaryCurrency = user?.currency_default || 'BRL';
  const { banks, initialLoading: banksLoading, reload: reloadBanks } = useBanks();
  const { accounts, initialLoading: accountsLoading, reload: reloadAccounts } = useAccounts();
  const { categories } = useCategories();
  const loaded = !banksLoading && !accountsLoading;

  const sortedBanks = useMemo(() => sortBanks(banks), [banks]);
  // Sem banco na URL (ou com um que nao existe) a pagina mostra todos.
  const bank = banks.find((b) => b.id === searchParams.get('banco')) || null;

  const checkingList = useMemo(() => filterChecking(accounts), [accounts]);
  const creditCardList = useMemo(() => filterCreditCard(accounts), [accounts]);
  const investmentList = useMemo(() => filterInvestment(accounts), [accounts]);
  const expenseCategories = useMemo(() => filterExpense(categories), [categories]);
  const incomeCategories = useMemo(() => filterIncome(categories), [categories]);

  const bankAccounts = useMemo(() => (bank ? accounts.filter((a) => a.bank_id === bank.id) : accounts), [accounts, bank]);
  const checking = bank ? bankAccounts.find((a) => a.type === 'checking') : null;
  const creditCard = bank ? bankAccounts.find((a) => a.type === 'credit_card') : null;
  const investment = bank ? bankAccounts.find((a) => !!a.investment_account) : null;

  const tabs = bank
    ? [checking && 'extrato', creditCard && 'cartao', investment && 'inv'].filter(Boolean)
    : [checkingList.length > 0 && 'extrato', creditCardList.length > 0 && 'cartao', investmentList.length > 0 && 'inv'].filter(Boolean);
  const requestedTab = searchParams.get('tab');
  const tab = tabs.includes(requestedTab) ? requestedTab : tabs[0];

  // Um mes so' para a pagina toda. Sem escolha do usuario, conta e
  // investimentos abrem no mes atual e o cartao na fatura que pede atencao.
  const [month, setMonth] = useState(null);
  const [mode, setMode] = useState('month');
  const [year, setYear] = useState(() => Number(localIsoDate().slice(0, 4)));
  const swipeStart = useRef(null);
  // A busca fica aqui para o seletor de mes dar lugar ao aviso de que
  // ela vale para tudo. Trocar de banco ou de aba comeca uma busca vazia.
  const searchScope = `${bank?.id || 'todos'}:${tab}`;
  const [searchState, setSearchState] = useState({ scope: '', text: '' });
  const search = searchState.scope === searchScope ? searchState.text : '';
  const setSearch = (text) => setSearchState({ scope: searchScope, text });
  const searching = !!search.trim();
  // Lugar, na linha das abas, onde a aba aberta coloca a busca e os filtros.
  const [toolsSlot, setToolsSlot] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [editingTx, setEditingTx] = useState(null);
  const [payingInvoice, setPayingInvoice] = useState(false);
  const [newBankOpen, setNewBankOpen] = useState(false);
  usePageActions([{ key: 'new-bank', label: 'Novo banco', icon: IconBank, onSelect: () => setNewBankOpen(true) }]);

  // O que e' lancado pelo botao "+" tambem precisa atualizar as listas das abas.
  useEffect(() => onDataChanged(() => setRefreshKey((k) => k + 1)), []);

  // Faturas de todos os cartoes: a pagina de um banco usa a do seu cartao e a
  // de "Todos" usa todas.
  const cardAccounts = useMemo(() => accounts.filter((a) => a.type === 'credit_card' && a.credit_card), [accounts]);
  const cardKey = cardAccounts.map((a) => a.credit_card.id).join(',');
  const { data: invoicesByCard, loading: invoicesLoading, reload: reloadInvoices } = useFetch(
    async () => {
      const results = await Promise.all(cardAccounts.map((a) => creditCardsApi.invoices(a.credit_card.id)));
      const map = {};
      cardAccounts.forEach((a, i) => {
        map[a.credit_card.id] = results[i]?.invoices || [];
      });
      return map;
    },
    [cardKey],
    { cacheKey: 'accounts.invoices' }
  );
  const { data: quotesData } = useFetch(() => quotesApi.list(), [], { cacheKey: 'accounts.quotes' });
  const rates = useMemo(
    () => Object.fromEntries((quotesData?.quotes || []).map((q) => [q.currency, q.brl_rate])),
    [quotesData]
  );
  const { data: assetsData, reload: reloadAssets } = useFetch(
    (signal) => investmentsApi.listAssets(false, signal),
    [],
    { cacheKey: 'accounts.assets' }
  );

  const cardId = creditCard?.credit_card?.id;
  const invoices = (cardId && invoicesByCard?.[cardId]) || [];
  const invoice = bank ? pickInvoice(invoices, month) : null;
  const currentMonth = localIsoDate().slice(0, 7);
  const accountMonth = month ?? currentMonth;
  const shownMonth = month ?? ((bank && tab === 'cartao' && invoice?.reference_month.slice(0, 7)) || currentMonth);

  // A busca vale para todo o historico: enquanto ela dura, a lista volta no lugar da visao anual.
  const yearly = mode === 'year' && !searching;
  function changeMode(next) {
    // O ano aberto e' o do mes que estava na tela (o futuro nao tem visao anual).
    if (next === 'year') setYear(Math.min(Number(shownMonth.slice(0, 4)), Number(currentMonth.slice(0, 4))));
    else if (mode === 'year' && Number(shownMonth.slice(0, 4)) !== year) setMonth(`${year}-${shownMonth.slice(5, 7)}`);
    setMode(next);
  }
  function openMonth(m) {
    setMonth(`${year}-${String(m).padStart(2, '0')}`);
    setMode('month');
  }

  // Total aplicado por conta de investimento.
  const investedByAccount = useMemo(() => {
    const map = {};
    (assetsData?.assets || []).forEach((a) => {
      const value = a.position.current_amount != null ? a.position.current_amount : a.position.invested_amount;
      map[a.investment_account_id] = (map[a.investment_account_id] || 0) + value;
    });
    return map;
  }, [assetsData]);
  const investedOf = (account) => (account ? investedByAccount[account.investment_account.id] || 0 : 0);

  const bankById = useMemo(() => Object.fromEntries(banks.map((b) => [b.id, b])), [banks]);
  const bankOrder = useMemo(() => Object.fromEntries(sortedBanks.map((b, i) => [b.id, i])), [sortedBanks]);
  const byBankOrder = (a, b) => bankOrder[a.bank.id] - bankOrder[b.bank.id];

  // Linhas e totais da visao "Todos".
  const cardRows = useMemo(
    () =>
      cardAccounts
        .map((account) => ({
          account,
          bank: bankById[account.bank_id],
          invoice: pickInvoice(invoicesByCard?.[account.credit_card.id] || [], month),
        }))
        .filter((r) => r.bank)
        .sort(byBankOrder),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cardAccounts, bankById, invoicesByCard, month, bankOrder]
  );
  const investmentRows = useMemo(
    () =>
      investmentList
        .map((account) => ({
          account,
          bank: bankById[account.bank_id],
          total: account.balance + (investedByAccount[account.investment_account.id] || 0),
        }))
        .filter((r) => r.bank)
        .sort(byBankOrder),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [investmentList, bankById, investedByAccount, bankOrder]
  );

  if (!loaded) {
    return (
      <div className="screen active">
        <Skeleton width={220} height={32} style={{ marginBottom: 24 }} />
        <Skeleton width="100%" height={92} radius={10} />
      </div>
    );
  }

  function selectBank(id) {
    // O mes escolhido vale para a pagina toda, entao continua ao trocar de banco.
    setSearchState({ scope: '', text: '' });
    setSearchParams(id ? { banco: id, tab: tab || 'extrato' } : { tab: tab || 'extrato' }, { replace: true });
  }

  // Celular: arrastar para o lado troca de banco, em ordem (Todos, banco 1, 2, ... e volta para Todos).
  function onTouchStart(e) {
    const t0 = e.touches[0];
    const blocked = e.target.closest?.('input, textarea, .bank-filter-pop, .month-pop, .bank-switch-pop, .modal-overlay');
    swipeStart.current = blocked || window.innerWidth > 720 ? null : { x: t0.clientX, y: t0.clientY };
  }
  function onTouchEnd(e) {
    const s = swipeStart.current;
    swipeStart.current = null;
    if (!s || sortedBanks.length === 0) return;
    const t1 = e.changedTouches[0];
    const dx = t1.clientX - s.x;
    const dy = t1.clientY - s.y;
    if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const ids = [null, ...sortedBanks.map((b) => b.id)];
    const at = ids.indexOf(bank?.id ?? null);
    const step = dx < 0 ? 1 : -1;
    selectBank(ids[(at + step + ids.length) % ids.length]);
  }

  function selectTab(next) {
    if (next !== tab) setSearchState({ scope: '', text: '' });
    setSearchParams(bank ? { banco: bank.id, tab: next } : { tab: next }, { replace: true });
  }

  function refreshAll() {
    reloadAccounts();
    reloadInvoices();
    reloadAssets();
    notifyDataChanged();
  }

  // So' a aba aberta recebe a busca e ocupa o lugar dela na linha das abas.
  function tabProps(key) {
    const active = tab === key;
    return {
      toolsSlot: active ? toolsSlot : null,
      search: active ? search : '',
      onSearch: setSearch,
      refreshKey,
      onEdit: setEditingTx,
    };
  }

  const stats = [];
  let patrimonyText = '';
  if (bank) {
    const currency = (checking || creditCard || investment).currency;
    const patrimony = (checking?.balance || 0) + (investment?.balance || 0) + investedOf(investment);
    const noInvoiceLabel = invoices.length > 0 ? 'sem fatura neste mês' : 'sem faturas';
    // O card mostra o que falta pagar; o que ja foi pago aparece embaixo.
    const paidLabel = invoice?.paid_amount > 0 ? `${fmt(invoice.paid_amount, currency)} já pago` : '';
    const dueDayLabel = invoice && (invoice.outstanding_amount > 0 || !paidLabel) ? `vence ${fmtDay(invoice.due_date)}` : '';
    const dueLabel = [dueDayLabel, paidLabel].filter(Boolean).join(' · ') || noInvoiceLabel;
    if (checking) {
      stats.push({ key: 'extrato', label: 'Conta corrente', value: fmt(checking.balance, checking.currency), sub: 'disponível' });
    }
    if (creditCard) {
      stats.push({
        key: 'cartao',
        label: 'Cartão de crédito',
        value: invoicesLoading && !invoice ? '—' : fmt(invoice?.outstanding_amount || 0, creditCard.currency),
        sub: dueLabel,
        // Vale tambem para fatura aberta: da para pagar antes do fechamento.
        payable: !!invoice && invoice.outstanding_amount > 0,
      });
    }
    if (investment) {
      stats.push({
        key: 'inv',
        label: 'Investido',
        value: fmt(investment.balance + investedOf(investment), investment.currency),
        sub: `${fmt(investment.balance, investment.currency)} em caixa para investir`,
      });
    }
    patrimonyText = fmt(patrimony, currency);
  } else {
    // Sem nenhum valor, a soma e' zero em real.
    const sumOf = (entries, sub) => (entries.length ? totalsText(entries, rates, sub) : { main: fmt(0, 'BRL'), sub });
    const checkingTotals = splitTotals(
      checkingList.map((a) => ({ currency: a.currency, value: a.balance })),
      primaryCurrency,
      'disponível'
    );
    const cardTotals = splitTotals(
      cardRows.filter((r) => r.invoice).map((r) => ({ currency: r.account.currency, value: r.invoice.outstanding_amount })),
      primaryCurrency,
      'em aberto nas faturas do mês'
    );
    const investmentEntries = investmentRows.map((r) => ({ currency: r.account.currency, value: r.total }));
    const cashEntries = investmentRows.map((r) => ({ currency: r.account.currency, value: r.account.balance }));
    const investmentTotals = sumOf(investmentEntries, '');
    // Mesmo texto do banco individual, com o caixa de todos os bancos somado.
    const cash = convertible(cashEntries, rates) ? fmt(toBrl(cashEntries, rates), 'BRL') : totalsText(cashEntries, rates, '').main;
    investmentTotals.sub = `${cash} em caixa para investir`;
    if (tabs.includes('extrato')) stats.push({ key: 'extrato', label: 'Conta corrente', value: checkingTotals.main, sub: checkingTotals.sub });
    if (tabs.includes('cartao')) stats.push({ key: 'cartao', label: 'Cartão de crédito', value: cardTotals.main, sub: cardTotals.sub });
    if (tabs.includes('inv')) stats.push({ key: 'inv', label: 'Investido', value: investmentTotals.main, sub: investmentTotals.sub });
  }
  const statClass = { extrato: '', cartao: ' card-stat', inv: ' inv-stat' };

  return (
    <div className="screen active acct-swipe" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="acct-topbar">
        <div className="bank-title">
          {bank ? (
            <BankLogo bank={bank} size={56} />
          ) : (
            <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
              <IconBank />
            </div>
          )}
          <div>
            <h1>{bank ? bank.name : 'Contas & Bancos'}</h1>
            {bank ? (
              <div className="bank-sub">
                Patrimônio<span className="bank-sub-extra"> neste banco</span> <b className="num">{patrimonyText}</b>
              </div>
            ) : (
              <p className="page-sub">Seu dinheiro em um só lugar.</p>
            )}
          </div>
        </div>
        <div className="acct-side">
          <BankStrip banks={sortedBanks} selectedId={bank?.id} onSelect={selectBank} />
          {/* A busca vale para tudo, entao o mes fica apagado enquanto ela dura. */}
          <PeriodSelector
            mode={mode}
            onModeChange={changeMode}
            month={shownMonth}
            onMonthChange={setMonth}
            year={year}
            onYearChange={setYear}
            disabled={searching}
            title={searching ? 'A busca vale para todo o histórico' : undefined}
          />
        </div>
      </div>

      {banks.length === 0 && <div className="empty-card"><EmptyState icon={IconBank} title="Nenhum banco cadastrado ainda" subtitle="Use o + para cadastrar o primeiro." /></div>}

      {tab && (
        <>
          <div className={`bank-stats n${tabs.length}`}>
            {stats.map((s) =>
              s.key === 'cartao' ? (
                <div
                  key={s.key}
                  className={`bank-stat${statClass[s.key]}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => selectTab(s.key)}
                  onKeyDown={(e) => e.key === 'Enter' && selectTab(s.key)}
                >
                  <div className="bank-stat-label">
                    {s.label}
                    {s.payable && (
                      <span
                        className="bank-stat-action"
                        role="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPayingInvoice(true);
                        }}
                      >
                        Pagar fatura
                      </span>
                    )}
                  </div>
                  <div className="bank-stat-value num">{s.value}</div>
                  <div className="bank-stat-sub">{s.sub}</div>
                </div>
              ) : (
                <button key={s.key} type="button" className={`bank-stat${statClass[s.key]}`} onClick={() => selectTab(s.key)}>
                  <div className="bank-stat-label">{s.label}</div>
                  <div className="bank-stat-value num">{s.value}</div>
                  <div className="bank-stat-sub">{s.sub}</div>
                </button>
              )
            )}
          </div>

          <div className="bank-tabs">
            {tabs.map((key) => (
              <button key={key} type="button" className={`bank-tab${tab === key ? ' active' : ''}`} onClick={() => selectTab(key)}>
                {TAB_LABELS[key]}
              </button>
            ))}
            <div className={`bank-tools${yearly ? ' bank-tools-year' : ''}`} ref={setToolsSlot} />
          </div>

          {yearly && (
            <>
              {tab === 'extrato' && <CheckingYear year={year} bankId={bank?.id} refreshKey={refreshKey} onOpenMonth={openMonth} />}
              {tab === 'cartao' && (
                <CardsYear
                  year={year}
                  cards={(bank ? [creditCard] : cardAccounts).map((a) => ({ currency: a.currency, invoices: invoicesByCard?.[a.credit_card.id] || [] }))}
                  rates={rates}
                  loading={!invoicesByCard}
                  onOpenMonth={openMonth}
                />
              )}
              {tab === 'inv' && <InvestmentsYear year={year} bankId={bank?.id} onOpenMonth={openMonth} />}
            </>
          )}

          {/* As abas carregam juntas e ficam montadas: trocar de aba e' imediato.
              Na visao anual ficam escondidas, so' com a busca delas a mostra. */}
          {bank ? (
            <div key={bank.id} hidden={yearly}>
              {checking && (
                <div hidden={tab !== 'extrato'}>
                  <BankTransactionsTab
                    key={checking.id}
                    account={checking}
                    categories={categories}
                    month={accountMonth}
                    {...tabProps('extrato')}
                    onPaid={refreshAll}
                  />
                </div>
              )}
              {creditCard && (
                <div hidden={tab !== 'cartao'}>
                  <BankCardTab
                    key={creditCard.id}
                    cardId={cardId}
                    accountId={creditCard.id}
                    invoice={invoice}
                    invoicesPending={invoicesLoading && invoices.length === 0}
                    month={shownMonth}
                    closingDay={creditCard.credit_card?.closing_day}
                    currency={creditCard.currency}
                    categories={categories}
                    {...tabProps('cartao')}
                  />
                </div>
              )}
              {investment && (
                <div hidden={tab !== 'inv'}>
                  <BankInvestmentsTab key={investment.id} account={investment} month={accountMonth} {...tabProps('inv')} />
                </div>
              )}
            </div>
          ) : (
            <div key="todos" hidden={yearly}>
              {tabs.includes('extrato') && (
                <div hidden={tab !== 'extrato'}>
                  <AllCheckingTab accounts={checkingList} banks={banks} month={accountMonth} {...tabProps('extrato')} />
                </div>
              )}
              {tabs.includes('cartao') && (
                <div hidden={tab !== 'cartao'}>
                  <AllCardsTab
                    rows={cardRows}
                    accounts={accounts}
                    banks={banks}
                    categories={categories}
                    invoicesPending={invoicesLoading && !invoicesByCard}
                    {...tabProps('cartao')}
                  />
                </div>
              )}
              {tabs.includes('inv') && (
                <div hidden={tab !== 'inv'}>
                  <BankInvestmentsTab account={null} month={accountMonth} {...tabProps('inv')} />
                </div>
              )}
            </div>
          )}
        </>
      )}

      <BankConfigModal
        open={newBankOpen}
        bank={null}
        creditCardAccount={null}
        checkingAccount={null}
        investmentAccount={null}
        onClose={() => setNewBankOpen(false)}
        onSaved={() => {
          setNewBankOpen(false);
          reloadBanks();
          reloadAccounts();
        }}
      />

      <TransactionModal
        open={!!editingTx}
        transaction={editingTx}
        checkingAccounts={checkingList}
        creditCardAccounts={creditCardList}
        investmentAccounts={investmentList}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onClose={() => setEditingTx(null)}
        onCreated={() => {
          setEditingTx(null);
          refreshAll();
        }}
        onDeleted={() => {
          setEditingTx(null);
          refreshAll();
        }}
      />

      {bank && (
        <PayInvoiceModal
          open={payingInvoice}
          card={creditCard?.credit_card}
          invoice={invoice}
          bankName={bank.name}
          bankId={bank.id}
          checkingAccounts={checkingList}
          onClose={() => setPayingInvoice(false)}
          onPaid={() => {
            setPayingInvoice(false);
            refreshAll();
          }}
        />
      )}
    </div>
  );
}
