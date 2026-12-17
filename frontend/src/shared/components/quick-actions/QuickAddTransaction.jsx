// Atalho global "+" para criar rapidamente uma transação, transferência ou compra de ativo.
// Usado por: shared/components/layout/AppLayout.jsx

import { useExclusivePopup } from '../../ui/popups/useExclusivePopup';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { useAccounts } from '../../hooks/resources/useAccounts';
import { useCategories } from '../../hooks/resources/useCategories';
import {
  checkingAccounts as filterChecking,
  creditCardAccounts as filterCreditCard,
  investmentAccounts as filterInvestment,
} from '../../utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../utils/categories';
import { notifyDataChanged } from '../../utils/dataChanged';
import { setValuesHidden, subscribePrivacy, valuesHidden } from '../../utils/privacy';
import { IconArrowDown, IconArrowUp, IconEye, IconEyeOff, IconInstallments, IconPencil, IconPlus, IconRepeat, IconSwap, IconUser, IconUsers } from '../icons/index';
import { emitFriendsAction } from '../../utils/friendsActions';
import AssetTradeFlow from './AssetTradeFlow';
import { usePageActionsList } from './PageActions';
import { isAdminPath } from '../layout/navigation';
import TransactionModal from '../../ui/modals/transactions/TransactionModal';
import TransferModal from '../../ui/modals/transactions/TransferModal';
import RecurringModal from '../../ui/modals/recurring/RecurringModal';

function isTypingTarget(element) {
  return element instanceof HTMLElement && (element.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(element.tagName));
}

export default function QuickAddTransaction() {
  const [menuOpen, setMenuOpen] = useState(false);
  useExclusivePopup(menuOpen, () => setMenuOpen(false));
  const hidden = useSyncExternalStore(subscribePrivacy, valuesHidden);
  const [modal, setModal] = useState(null);
  const [tradeKind, setTradeKind] = useState(null);
  const { pathname, search } = useLocation();
  const pageActions = usePageActionsList();
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const checkingAccounts = useMemo(() => filterChecking(accounts), [accounts]);
  const creditCardAccounts = useMemo(() => filterCreditCard(accounts), [accounts]);
  const investmentAccounts = useMemo(() => filterInvestment(accounts), [accounts]);
  const expenseCategories = useMemo(() => filterExpense(categories), [categories]);
  const incomeCategories = useMemo(() => filterIncome(categories), [categories]);

  // Na area de administracao o menu so tem as acoes da pagina (sem transacoes).
  const onAdmin = isAdminPath(pathname);

  // Na tela de Parcelas o menu tambem cadastra uma compra parcelada.
  const onInstallments = pathname === '/parcelas';

  // Na visao geral de Amigos o menu so tem as acoes da area (a pagina abre os modais).
  // /amigos = visao geral; /amigos/grupos/:id = grupo; /amigos/:id = amigo.
  const friendsMode = pathname === '/amigos' ? 'overview' : /^\/amigos\/grupos\/[^/]+$/.test(pathname) ? 'group' : /^\/amigos\/[^/]+$/.test(pathname) ? 'friend' : null;
  const onFriends = friendsMode !== null;

  // Na de Recorrentes, cadastra uma recorrente.
  const onRecurring = pathname === '/recorrentes';

  const bankId = pathname === '/contas' ? new URLSearchParams(search).get('banco') || undefined : undefined;

  // Nas telas de investimentos o menu tambem compra e vende: as do menu
  // "Investimentos" e a aba de investimentos de um banco. Sem conta nem cartao,
  // ela e' a unica aba do banco e abre mesmo sem aparecer na URL.
  const investment = investmentAccounts.find((a) => a.bank_id === bankId);
  const onBankInvestments =
    !!investment &&
    (new URLSearchParams(search).get('tab') === 'inv' ||
      ![...checkingAccounts, ...creditCardAccounts].some((a) => a.bank_id === bankId));
  const onInvestmentPages = pathname.startsWith('/investimentos');
  const onInvestments = onBankInvestments || (onInvestmentPages && investmentAccounts.length > 0);

  const defaultAccountRef = useMemo(() => {
    if (!bankId) return '';
    const checking = checkingAccounts.find((a) => a.bank_id === bankId);
    const card = creditCardAccounts.find((a) => a.bank_id === bankId);
    if (card && new URLSearchParams(search).get('tab') === 'cartao') return `credit:${card.id}`;
    if (checking) return `checking:${checking.id}`;
    return card ? `credit:${card.id}` : '';
  }, [bankId, search, checkingAccounts, creditCardAccounts]);

  // Atalhos: N abre uma transacao e T uma transferencia; nas telas de
  // investimentos, C compra e V vende.
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') setMenuOpen(false);
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(document.activeElement) || document.querySelector('.modal-overlay.active')) return;
      const key = e.key.toLowerCase();
      let action;
      if (onAdmin) return;
      if (onFriends) {
        if (key === 'n') action = () => emitFriendsAction('expense');
        else if (key === 'f' && friendsMode === 'overview') action = () => emitFriendsAction('friend');
        else if (key === 'g' && friendsMode === 'overview') action = () => emitFriendsAction('group');
        else if (key === 'a' && friendsMode !== 'overview') action = () => emitFriendsAction('settle');
        else if (key === 'c' && friendsMode === 'friend') action = () => emitFriendsAction('charge');
      } else if (key === 'n') action = () => setModal('transaction');
      else if (key === 't' && !onFriends) action = () => setModal('transfer');
      else if (key === 'p' && onInstallments) action = () => setModal('installment');
      else if (key === 'r' && onRecurring) action = () => setModal('recurring');
      else if (key === 'c' && onInvestments) action = () => setTradeKind('buy');
      else if (key === 'v' && onInvestments) action = () => setTradeKind('sell');
      if (!action) return;
      e.preventDefault();
      setMenuOpen(false);
      action();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onAdmin, onInvestments, onInstallments, onRecurring, onFriends, friendsMode]);

  function openModal(kind) {
    setMenuOpen(false);
    setModal(kind);
  }

  function openTrade(kind) {
    setMenuOpen(false);
    setTradeKind(kind);
  }

  function friendsAction(action) {
    setMenuOpen(false);
    emitFriendsAction(action);
  }

  function handleCreated() {
    setModal(null);
    notifyDataChanged();
  }

  // Pagina admin sem acoes: nao ha o que mostrar no +.
  if (onAdmin && pageActions.length === 0) return null;

  return (
    <>
      {menuOpen && <div className="quick-add-scrim" onClick={() => setMenuOpen(false)} />}
      <div className={`quick-add${menuOpen ? ' open' : ''}`}>
        <div className="quick-add-menu">
          {/* so no celular: no desktop o olho fica na barra lateral */}
          {!onAdmin && (
          <button
            type="button"
            className="quick-add-privacy"
            onClick={() => {
              setMenuOpen(false);
              setValuesHidden(!hidden);
            }}
          >
            <span className="quick-add-label">{hidden ? 'Mostrar valores' : 'Ocultar valores'}</span>
            <span className="quick-add-dot">{hidden ? <IconEye strokeLinecap="round" strokeLinejoin="round" /> : <IconEyeOff strokeLinecap="round" strokeLinejoin="round" />}</span>
          </button>
          )}
          {pageActions.map((action) => (
            <button
              type="button"
              key={action.key}
              onClick={() => {
                setMenuOpen(false);
                action.onSelect();
              }}
            >
              <span className="quick-add-label">{action.label}</span>
              <span className="quick-add-dot">
                <action.icon strokeLinecap="round" strokeLinejoin="round" />
              </span>
            </button>
          ))}
          {onFriends && (
            <>
              {friendsMode === 'friend' && (
                <button type="button" onClick={() => friendsAction('charge')}>
                  <span className="quick-add-label">Cobrar</span>
                  <span className="quick-add-dot">
                    <IconUser strokeLinecap="round" strokeLinejoin="round" />
                  </span>
                </button>
              )}
              {friendsMode !== 'overview' && (
                <button type="button" onClick={() => friendsAction('settle')}>
                  <span className="quick-add-label">Acertar</span>
                  <span className="quick-add-dot">
                    <IconSwap strokeLinecap="round" strokeLinejoin="round" />
                  </span>
                </button>
              )}
              {friendsMode === 'overview' && (
                <>
                  <button type="button" onClick={() => friendsAction('group')}>
                    <span className="quick-add-label">Novo grupo</span>
                    <span className="quick-add-dot">
                      <IconUsers strokeLinecap="round" strokeLinejoin="round" />
                    </span>
                  </button>
                  <button type="button" onClick={() => friendsAction('friend')}>
                    <span className="quick-add-label">Adicionar amigo</span>
                    <span className="quick-add-dot">
                      <IconUser strokeLinecap="round" strokeLinejoin="round" />
                    </span>
                  </button>
                </>
              )}
              <button type="button" onClick={() => friendsAction('expense')}>
                <span className="quick-add-label">Nova despesa</span>
                <span className="quick-add-dot">
                  <IconPencil strokeLinecap="round" strokeLinejoin="round" />
                </span>
              </button>
            </>
          )}
          {onInvestments && (
            <>
              <button type="button" onClick={() => openTrade('sell')}>
                <span className="quick-add-label">Vender</span>
                <span className="quick-add-dot">
                  <IconArrowUp strokeLinecap="round" strokeLinejoin="round" />
                </span>
              </button>
              <button type="button" onClick={() => openTrade('buy')}>
                <span className="quick-add-label">Comprar</span>
                <span className="quick-add-dot">
                  <IconArrowDown strokeLinecap="round" strokeLinejoin="round" />
                </span>
              </button>
            </>
          )}
          {onInstallments && (
            <button type="button" onClick={() => openModal('installment')}>
              <span className="quick-add-label">Nova parcela</span>
              <span className="quick-add-dot">
                <IconInstallments strokeLinecap="round" strokeLinejoin="round" />
              </span>
            </button>
          )}
          {onRecurring && (
            <button type="button" onClick={() => openModal('recurring')}>
              <span className="quick-add-label">Nova recorrente</span>
              <span className="quick-add-dot">
                <IconRepeat strokeLinecap="round" strokeLinejoin="round" />
              </span>
            </button>
          )}
          {!onFriends && !onAdmin && (
            <>
              <button type="button" onClick={() => openModal('transfer')}>
                <span className="quick-add-label">Transferir</span>
                <span className="quick-add-dot">
                  <IconSwap strokeLinecap="round" strokeLinejoin="round" />
                </span>
              </button>
              <button type="button" onClick={() => openModal('transaction')}>
                <span className="quick-add-label">Nova transação</span>
                <span className="quick-add-dot">
                  <IconPencil strokeLinecap="round" strokeLinejoin="round" />
                </span>
              </button>
            </>
          )}
        </div>
        <button
          type="button"
          className="quick-add-fab"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Ações rápidas"
          aria-expanded={menuOpen}
        >
          <IconPlus strokeWidth="1.8" />
        </button>
      </div>

      <TransactionModal
        open={modal === 'transaction'}
        defaultAccountRef={defaultAccountRef}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        investmentAccounts={investmentAccounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onClose={() => setModal(null)}
        onCreated={handleCreated}
      />
      <TransactionModal
        open={modal === 'installment'}
        installmentOnly
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        investmentAccounts={investmentAccounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onClose={() => setModal(null)}
        onCreated={handleCreated}
      />
      {onRecurring && (
        <RecurringModal
          open={modal === 'recurring'}
          checkingAccounts={checkingAccounts}
          creditCardAccounts={creditCardAccounts}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          onClose={() => setModal(null)}
          onCreated={handleCreated}
        />
      )}
      <TransferModal
        open={modal === 'transfer'}
        checkingAccounts={checkingAccounts}
        investmentAccounts={investmentAccounts}
        onClose={() => setModal(null)}
        onCreated={handleCreated}
      />
      {onInvestments && (
        <AssetTradeFlow
          kind={tradeKind}
          initialInvestmentAccountId={onBankInvestments ? investment.investment_account.id : ''}
          onClose={() => setTradeKind(null)}
          onSaved={notifyDataChanged}
        />
      )}
    </>
  );
}
