// Testes do que fica em shared/: o menu lateral e o modal de transacao (criar, editar, excluir).

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../../test/helpers';
import Sidebar from '../shared/components/layout/Sidebar';
import TransactionModal from '../shared/ui/modals/transactions/TransactionModal';

const ACCOUNT = {
  id: 'a1', bank_id: 'b1', type: 'checking', name: 'Conta corrente', currency: 'BRL',
  balance: 1500, opening_balance: 1000, opening_balance_date: '2026-01-01', archived: false,
};
const EXPENSE = { id: 'c1', user_id: 'u1', name: 'Moradia', icon: 'home', color_hex: '#336699', kind: 'expense', archived: false };
const INCOME = { id: 'c2', user_id: 'u1', name: 'Salário', icon: 'wallet', color_hex: '#2a9d8f', kind: 'income', archived: false };
const TRANSACTION = {
  id: 't1', account_id: 'a1', category_id: 'c1', description: 'Mercado', amount: 50, type: 'expense',
  date: '2026-12-01', payment_method: 'debit', status: 'confirmed', installment_plan_id: null,
  installment_number: null, is_invoice_payment: false, is_transfer: false, transfer_pair_account_id: null,
  shared_expense_id: null, category: EXPENSE, account: ACCOUNT,
};

function openModal(props = {}) {
  const handlers = { onClose: vi.fn(), onCreated: vi.fn(), onDeleted: vi.fn() };
  renderApp(
    <TransactionModal
      open
      checkingAccounts={[ACCOUNT]}
      expenseCategories={[EXPENSE]}
      incomeCategories={[INCOME]}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

const descriptionInput = () => screen.getByPlaceholderText('Ex.: Supermercado, Salário, Uber...');
const amountInput = () => screen.getByPlaceholderText('R$ 0,00');
const sentTo = (calls, method, path) => calls.find((c) => c.method === method && c.path === path);

describe('TransactionModal', () => {
  it('creates an expense in the first checking account and category', async () => {
    const calls = mockApi({ 'POST transactions': { transaction: { ...TRANSACTION, id: 't2' } } });
    const { onCreated } = openModal();
    expect(await screen.findByRole('heading', { name: 'Nova transação' })).toBeInTheDocument();

    await userEvent.type(descriptionInput(), '  Aluguel ');
    await userEvent.type(amountInput(), '12345'); // digita centavos: R$ 123,45
    await userEvent.click(screen.getByRole('button', { name: 'Salvar transação' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(sentTo(calls, 'POST', 'transactions').body).toMatchObject({
      description: 'Aluguel',
      amount: 123.45,
      type: 'expense',
      account_id: 'a1',
      category_id: 'c1',
      payment_method: 'debit',
      installments_count: 1,
    });
    expect(await screen.findByText('Transação criada com sucesso.')).toBeInTheDocument();
  });

  it('switches to income and uses the first income category', async () => {
    const calls = mockApi({ 'POST transactions': { transaction: TRANSACTION } });
    const { onCreated } = openModal();
    await userEvent.click(await screen.findByText('↑ Receita'));
    await userEvent.type(descriptionInput(), 'Salário');
    await userEvent.type(amountInput(), '500000');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar transação' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(sentTo(calls, 'POST', 'transactions').body).toMatchObject({ type: 'income', category_id: 'c2', amount: 5000 });
  });

  it('sends nothing without a description or with a zero amount', async () => {
    const calls = mockApi();
    const { onCreated } = openModal();
    await userEvent.click(await screen.findByRole('button', { name: 'Salvar transação' }));
    await userEvent.type(descriptionInput(), 'Mercado');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar transação' }));

    expect(sentTo(calls, 'POST', 'transactions')).toBeUndefined();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('edits a transaction keeping its account and category', async () => {
    const calls = mockApi({ 'PATCH transactions/t1': { transaction: TRANSACTION } });
    const { onCreated } = openModal({ transaction: TRANSACTION });
    expect(await screen.findByRole('heading', { name: 'Editar transação' })).toBeInTheDocument();
    expect(descriptionInput()).toHaveValue('Mercado');

    await userEvent.clear(descriptionInput());
    await userEvent.type(descriptionInput(), 'Feira');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(sentTo(calls, 'PATCH', 'transactions/t1').body).toEqual({
      description: 'Feira',
      date: '2026-12-01',
      amount: 50,
      category_id: 'c1',
      account_id: 'a1',
    });
  });

  it('deletes a transaction after confirming', async () => {
    const calls = mockApi({ 'DELETE transactions/t1': null });
    const { onDeleted } = openModal({ transaction: TRANSACTION });
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir' }));

    const confirm = screen.getByRole('heading', { name: 'Excluir transação' }).closest('.modal-overlay');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Excluir' }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(sentTo(calls, 'DELETE', 'transactions/t1')).toBeDefined();
    expect(await screen.findByText('Transação excluída com sucesso.')).toBeInTheDocument();
  });
});

describe('Sidebar', () => {
  it('collapses to icons and stays collapsed on the next visit', async () => {
    mockApi();
    const { unmount } = renderApp(<Sidebar />);
    await userEvent.click(await screen.findByRole('button', { name: 'Recolher menu' }));
    // Recolhido, o nome do item fica na dica do icone.
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    unmount();
    renderApp(<Sidebar />);
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir menu' }));
    expect(screen.getByRole('button', { name: 'Recolher menu' })).toBeInTheDocument();
  });
});
