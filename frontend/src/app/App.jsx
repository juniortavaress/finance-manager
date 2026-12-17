// Raiz do app: providers, rotas e carregamento preguiçoso das páginas.
// Usado por: app/main.jsx

import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '../shared/auth/AuthContext';
import { ToastProvider } from '../shared/ui/toast/ToastContext';
import TooltipProvider from '../shared/ui/tooltip/TooltipProvider';
import ProtectedRoute from '../shared/components/layout/ProtectedRoute';
import AdminRoute from '../shared/components/layout/AdminRoute';
import AppLayout from '../shared/components/layout/AppLayout';
import LoadingScreen from '../shared/components/feedback/LoadingScreen';
const Login = lazy(() => import('../pages/auth/login/Login'));
const Register = lazy(() => import('../pages/auth/register/Register'));
const VerifyEmail = lazy(() => import('../pages/auth/verify-email/VerifyEmail'));
const ForgotPassword = lazy(() => import('../pages/auth/forgot-password/ForgotPassword'));
const ResetPassword = lazy(() => import('../pages/auth/reset-password/ResetPassword'));
const Dashboard = lazy(() => import('../pages/dashboard/Dashboard'));
const Accounts = lazy(() => import('../pages/accounts-and-banks/Accounts'));
const BankRedirect = lazy(() => import('../pages/accounts-and-banks/BankRedirect'));
const RecurringTransactions = lazy(() => import('../pages/recurring-transactions/RecurringTransactions'));
const Installments = lazy(() => import('../pages/installment-purchases/Installments'));
const Portfolio = lazy(() => import('../pages/investments/portfolio/Portfolio'));
const Movements = lazy(() => import('../pages/investments/movements/Movements'));
const Dividends = lazy(() => import('../pages/investments/dividends/Dividends'));
const Reports = lazy(() => import('../pages/reports/Reports'));
const ReportView = lazy(() => import('../pages/reports/ReportView'));
const Settings = lazy(() => import('../pages/settings/Settings'));
const Invite = lazy(() => import('../pages/auth/accept-invite/Invite'));
const FriendsOverview = lazy(() => import('../pages/friends/overview/FriendsOverview'));
const FriendDetail = lazy(() => import('../pages/friends/friend-detail/FriendDetail'));
const GroupDetail = lazy(() => import('../pages/friends/group-detail/GroupDetail'));
const AdminOverview = lazy(() => import('../pages/admin/overview/AdminOverview'));
const AdminUsers = lazy(() => import('../pages/admin/users/AdminUsers'));
const CorporateEvents = lazy(() => import('../pages/admin/corporate-events/CorporateEvents'));
const AuditLog = lazy(() => import('../pages/admin/audit-log/AuditLog'));

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <TooltipProvider />
        <AuthProvider>
          <Suspense fallback={<LoadingScreen />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/confirmar-email" element={<VerifyEmail />} />
            <Route path="/esqueci-senha" element={<ForgotPassword />} />
            <Route path="/redefinir-senha" element={<ResetPassword />} />
            <Route path="/convite/:kind/:token" element={<Invite />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="contas" element={<Accounts />} />
              <Route path="contas/:bankId" element={<BankRedirect />} />
              <Route path="recorrentes" element={<RecurringTransactions />} />
              <Route path="parcelas" element={<Installments />} />
              <Route path="lembretes" element={<Navigate to="/recorrentes" replace />} />
              <Route path="categorias" element={<Navigate to="/configuracoes?secao=categorias" replace />} />
              <Route path="amigos" element={<FriendsOverview />} />
              <Route path="amigos/lista" element={<Navigate to="/amigos?aba=pessoas" replace />} />
              <Route path="amigos/grupos" element={<Navigate to="/amigos?aba=grupos" replace />} />
              <Route path="amigos/grupos/:groupId" element={<GroupDetail />} />
              <Route path="amigos/:friendUserId" element={<FriendDetail />} />
              <Route path="investimentos" element={<Portfolio />} />
              <Route path="investimentos/carteira" element={<Navigate to="/investimentos" replace />} />
              <Route path="investimentos/movimentacoes" element={<Movements />} />
              <Route path="investimentos/compras-vendas" element={<Navigate to="/investimentos/movimentacoes" replace />} />
              <Route path="investimentos/dividendos" element={<Dividends />} />
              <Route path="relatorios" element={<Reports />} />
              <Route path="relatorios/:id" element={<ReportView />} />
              <Route path="cotacoes" element={<Navigate to="/investimentos" replace />} />
              <Route path="configuracoes" element={<Settings />} />
              <Route path="admin" element={<AdminRoute />}>
                <Route index element={<AdminOverview />} />
                <Route path="usuarios" element={<AdminUsers />} />
                <Route path="eventos" element={<CorporateEvents />} />
                <Route path="registro" element={<AuditLog />} />
              </Route>
            </Route>
          </Routes>
          </Suspense>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
