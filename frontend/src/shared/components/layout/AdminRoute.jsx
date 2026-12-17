// Barra as rotas da área de administração para quem não tem o papel admin (volta ao Dashboard).
// Usado por: app/App.jsx

import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

export default function AdminRoute() {
  const { user } = useAuth();
  if (!user?.is_admin) return <Navigate to="/" replace />;
  return <Outlet />;
}
