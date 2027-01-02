// Funções de cada recurso do backend (auth, bancos, contas, transações, investimentos...).
// Usado por: vários arquivos (67 no total)

import { api, downloadFile } from './client';

export const authApi = {
  login: (email, password) => api.post('/auth/login', { email, password }),
  register: (data) => api.post('/auth/register', data),
  verifyEmail: (token) => api.post('/auth/verify-email', { token }),
  resendVerification: (email, next) => api.post('/auth/resend-verification', { email, next }),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token, password) => api.post('/auth/reset-password', { token, password }),
  me: () => api.get('/auth/me'),
  updateMe: (data) => api.patch('/auth/me', data),
  uploadAvatar: (image) => api.put('/auth/me/avatar', image),
  removeAvatar: () => api.delete('/auth/me/avatar'),
  deleteAccount: (password) => api.delete('/auth/me', { password }),
  logout: () => api.post('/auth/logout'),
  sessions: (signal) => api.get('/auth/sessions', undefined, signal),
  revokeSession: (id) => api.delete(`/auth/sessions/${id}`),
  logoutAll: () => api.post('/auth/logout-all'),
  changePassword: (data) => api.patch('/auth/password', data),
};

export const dataApi = {
  exportAll: () => downloadFile('/export/'),
};

export const banksApi = {
  list: (signal) => api.get('/banks/', undefined, signal),
  create: (data) => api.post('/banks/', data),
  update: (id, data) => api.patch(`/banks/${id}`, data),
  archive: (id) => api.delete(`/banks/${id}`),
  usage: (id) => api.get(`/banks/${id}/usage`),
};

export const accountsApi = {
  list: (params, signal) => api.get('/accounts/', params, signal),
  create: (data) => api.post('/accounts/', data),
  update: (id, data) => api.patch(`/accounts/${id}`, data),
  archive: (id) => api.delete(`/accounts/${id}`),
  usage: (id) => api.get(`/accounts/${id}/usage`),
  yearly: (year, bankId, signal) => api.get('/accounts/yearly', { year, bank_id: bankId || undefined }, signal),
};

export const categoriesApi = {
  list: (params, signal) => api.get('/categories/', params, signal),
  create: (data) => api.post('/categories/', data),
  update: (id, data) => api.patch(`/categories/${id}`, data),
  archive: (id, body) => api.delete(`/categories/${id}`, body),
  usage: (id) => api.get(`/categories/${id}/usage`),
};

const MAX_PAGE_SIZE = 200;

export const transactionsApi = {
  list: (params, signal) => api.get('/transactions/', params, signal),
  // A lista inteira de um filtro: o servidor entrega no maximo 200 por vez.
  listAll: async (params, signal) => {
    const fetchPage = (page) => api.get('/transactions/', { ...params, page, page_size: MAX_PAGE_SIZE }, signal);
    const first = await fetchPage(1);
    const extraPages = Math.max(Math.ceil(first.total / MAX_PAGE_SIZE) - 1, 0);
    const rest = await Promise.all(Array.from({ length: extraPages }, (_, i) => fetchPage(i + 2)));
    return { ...first, transactions: [first, ...rest].flatMap((page) => page.transactions) };
  },
  create: (data) => api.post('/transactions/', data),
  update: (id, data) => api.patch(`/transactions/${id}`, data),
  remove: (id) => api.delete(`/transactions/${id}`),
  transfer: (data) => api.post('/transactions/transfer', data),
  updateTransfer: (id, data) => api.patch(`/transactions/transfer/${id}`, data),
};

export const recurringApi = {
  list: (params) => api.get('/recurring/', params),
  create: (data) => api.post('/recurring/', data),
  update: (id, data) => api.patch(`/recurring/${id}`, data),
  remove: (id) => api.delete(`/recurring/${id}`),
  markPaid: (id) => api.post(`/recurring/${id}/mark-paid`),
};

export const installmentsApi = {
  list: (params) => api.get('/installments/', params),
  get: (id) => api.get(`/installments/${id}`),
  advance: (id, data) => api.post(`/installments/${id}/advance`, data),
  cancelFrom: (id, installmentNumber) => api.delete(`/installments/${id}/from/${installmentNumber}`),
};

export const creditCardsApi = {
  invoices: (cardId, limit) => api.get(`/credit-cards/${cardId}/invoices`, { limit }),
  invoice: (cardId, invoiceId, signal) => api.get(`/credit-cards/${cardId}/invoices/${invoiceId}`, undefined, signal),
  payInvoice: (cardId, invoiceId, data) => api.post(`/credit-cards/${cardId}/invoices/${invoiceId}/pay`, data),
};

export const investmentsApi = {
  summary: (bankId, signal) => api.get('/investments/summary', { bank_id: bankId || undefined }, signal),
  listAssets: (archived, signal) => api.get('/investments/assets', { archived: archived ? 'true' : undefined }, signal),
  listAssetsLight: (signal) => api.get('/investments/assets/light', {}, signal),
  listCryptoSymbols: (signal) => api.get('/investments/crypto-symbols', {}, signal),
  createAsset: (data) => api.post('/investments/assets', data),
  updateAsset: (id, data) => api.patch(`/investments/assets/${id}`, data),
  removeAsset: (id) => api.delete(`/investments/assets/${id}`),
  buy: (assetId, data) => api.post(`/investments/assets/${assetId}/buy`, data),
  sell: (assetId, data) => api.post(`/investments/assets/${assetId}/sell`, data),
  listAssetTransactions: (params, signal) => api.get('/investments/asset-transactions', params, signal),
  updateAssetTransaction: (id, data) => api.patch(`/investments/asset-transactions/${id}`, data),
  removeAssetTransaction: (id) => api.delete(`/investments/asset-transactions/${id}`),
  redemptionPreview: (assetId, params, signal) =>
    api.get(`/investments/assets/${assetId}/redemption-preview`, params, signal),
  assetEvolution: (assetId, signal) => api.get(`/investments/assets/${assetId}/evolution`, {}, signal),
  profitEvolution: (bankId, signal) => api.get('/investments/profit-evolution', { bank_id: bankId || undefined }, signal),
  refreshMarketData: () => api.post('/investments/refresh-market-data', {}),
};

export const marketDataApi = {
  listCorporateEvents: (signal) => api.get('/market-corporate-events', {}, signal),
  createCorporateEvent: (data) => api.post('/market-corporate-events', data),
  removeCorporateEvent: (id) => api.delete(`/market-corporate-events/${id}`),
};

export const adminApi = {
  overview: (days, signal) => api.get('/admin/overview', { days }, signal),
  users: (params, signal) => api.get('/admin/users', params, signal),
  user: (id, signal) => api.get(`/admin/users/${id}`, undefined, signal),
  setRole: (id, role) => api.patch(`/admin/users/${id}`, { role }),
  block: (id, reason) => api.post(`/admin/users/${id}/block`, { reason }),
  unblock: (id) => api.post(`/admin/users/${id}/unblock`),
  logoutAll: (id) => api.post(`/admin/users/${id}/logout-all`),
  remove: (id) => api.delete(`/admin/users/${id}`),
  auditLog: (params, signal) => api.get('/admin/audit-log', params, signal),
};

export const dividendsApi = {
  list: (params, signal) => api.get('/dividends/', typeof params === 'object' ? params : { limit: params }, signal),
  summary: (params, signal) => api.get('/dividends/summary', params, signal),
  create: (data) => api.post('/dividends/', data),
  update: (id, data) => api.patch(`/dividends/${id}`, data),
  remove: (id) => api.delete(`/dividends/${id}`),
  listSchedules: () => api.get('/dividends/schedules'),
  createSchedule: (data) => api.post('/dividends/schedules', data),
  updateSchedule: (id, data) => api.patch(`/dividends/schedules/${id}`, data),
  removeSchedule: (id) => api.delete(`/dividends/schedules/${id}`),
};

export const dashboardApi = {
  spendingByCategory: (year, month) => api.get('/dashboard/spending-by-category', { year, month }),
  balanceByBank: () => api.get('/dashboard/balance-by-bank'),
  expenseBreakdown: (year, month) => api.get('/dashboard/expense-breakdown', { year, month }),
  insights: (year, month, signal) => api.get('/dashboard/insights', { year, month }, signal),
  yearInsights: (year, signal) => api.get('/dashboard/insights/year', { year }, signal),
};

export const reportsApi = {
  overview: (start, end, signal) => api.get('/reports/overview', { start, end }, signal),
  statement: (start, end, signal) => api.get('/reports/statement', { start, end }, signal),
  portfolio: (start, end, signal) => api.get('/reports/portfolio', { start, end }, signal),
  tax: (year, signal) => api.get('/reports/tax', { year }, signal),
};

export const quotesApi = {
  list: () => api.get('/quotes/'),
};

export const friendsApi = {
  search: (q) => api.get('/friends/search', { q }),
  list: (signal) => api.get('/friends/', undefined, signal),
  requests: () => api.get('/friends/requests'),
  sendRequest: (addresseeId) => api.post('/friends/requests', { addressee_id: addresseeId }),
  acceptRequest: (id) => api.post(`/friends/requests/${id}/accept`),
  rejectRequest: (id) => api.post(`/friends/requests/${id}/reject`),
  expenses: (friendUserId) => api.get(`/friends/${friendUserId}/expenses`),
  history: (friendUserId) => api.get(`/friends/${friendUserId}/history`),
  balance: (friendUserId) => api.get(`/friends/${friendUserId}/balance`),
  accounts: (friendUserId) => api.get(`/friends/${friendUserId}/accounts`),
  activity: (limit) => api.get('/friends/activity', { limit }),
  charges: () => api.get('/friends/charges'),
  createCharge: (friendUserId, data) => api.post(`/friends/${friendUserId}/charges`, data),
  dismissCharge: (id) => api.post(`/friends/charges/${id}/dismiss`),
  snoozeReminder: (friendUserId) => api.post(`/friends/${friendUserId}/snooze-reminder`),
  setPrefs: (friendUserId, data) => api.patch(`/friends/${friendUserId}/prefs`, data),
  removeFriend: (friendUserId) => api.delete(`/friends/${friendUserId}`),
  cancelRequest: (id) => api.delete(`/friends/requests/${id}`),
  createPlaceholder: (data) => api.post('/friends/placeholder', data),
  link: () => api.get('/friends/link'),
  regenerateLink: () => api.post('/friends/link/regenerate'),
  previewLink: (token) => api.get(`/friends/link/${token}`),
  acceptLink: (token) => api.post(`/friends/link/${token}/accept`),
};

export const groupsApi = {
  list: (signal) => api.get('/groups/', undefined, signal),
  create: (data) => api.post('/groups/', data),
  get: (id, signal) => api.get(`/groups/${id}`, undefined, signal),
  update: (id, data) => api.patch(`/groups/${id}`, data),
  addMember: (id, userId) => api.post(`/groups/${id}/members`, { user_id: userId }),
  removeMember: (id, userId) => api.delete(`/groups/${id}/members/${userId}`),
  remove: (id) => api.delete(`/groups/${id}`),
  simplify: (id, signal) => api.get(`/groups/${id}/simplify`, undefined, signal),
  leave: (id) => api.post(`/groups/${id}/leave`),
  previewInvite: (token) => api.get(`/groups/invite/${token}`),
  joinByInvite: (token) => api.post(`/groups/invite/${token}/join`),
};

export const sharedExpensesApi = {
  create: (data) => api.post('/shared-expenses/', data),
  update: (id, data) => api.patch(`/shared-expenses/${id}`, data),
  remove: (id) => api.delete(`/shared-expenses/${id}`),
  linkPayment: (id, accountId, categoryId) =>
    api.post(`/shared-expenses/${id}/link-payment`, { account_id: accountId, category_id: categoryId }),
  pendingPayments: () => api.get('/shared-expenses/pending-payments'),
};

export const settlementsApi = {
  list: (params) => api.get('/settlements/', params),
  create: (data) => api.post('/settlements/', data),
  receive: (data) => api.post('/settlements/receive', data),
  recordReceipt: (id, accountId, categoryId) =>
    api.post(`/settlements/${id}/record-receipt`, { account_id: accountId, category_id: categoryId }),
  pendingReceipts: () => api.get('/settlements/pending-receipts'),
  pendingConfirmations: () => api.get('/settlements/pending-confirmations'),
  confirm: (id) => api.post(`/settlements/${id}/confirm`),
  contest: (id) => api.post(`/settlements/${id}/contest`),
  remove: (id) => api.delete(`/settlements/${id}`),
};
