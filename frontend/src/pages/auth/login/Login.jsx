// Página de login (/login).
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useState } from 'react';
import { useNavigate, useLocation, Navigate, Link } from 'react-router-dom';
import AuthShell from '../../../shared/components/layout/AuthShell';
import CheckEmailNotice from '../../../shared/components/layout/CheckEmailNotice';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { IconEye, IconEyeOff } from '../../../shared/components/icons/index';
import { useFormError } from '../../../shared/hooks/useFormError';

const REMEMBERED_EMAIL_KEY = 'cofre_remembered_email';

export default function Login() {
  const { login, isAuthenticated, loading } = useAuth();
  const { showError } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBERED_EMAIL_KEY) || '');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => !!localStorage.getItem(REMEMBERED_EMAIL_KEY));
  const [showPassword, setShowPassword] = useState(false);
  const [, setError] = useFormError();
  const [submitting, setSubmitting] = useState(false);
  const [unverified, setUnverified] = useState(false);

  if (!loading && isAuthenticated) {
    const from = location.state?.from?.pathname || '/';
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      if (rememberMe) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
      } else {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      if (err.code === 'email_not_verified') {
        setUnverified(true);
        return;
      }
      const message = err.message || 'Nao foi possivel entrar';
      setError(message);
      showError(message);
    } finally {
      setSubmitting(false);
    }
  }

  if (unverified) {
    return (
      <AuthShell>
        <CheckEmailNotice
          email={email.trim()}
          next={location.state?.from?.pathname}
          onBack={() => setUnverified(false)}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="login-title">Entrar</div>
      <div className="login-subtitle">Acesse sua conta para continuar</div>

      <form className="login-form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            placeholder="voce@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="password">Senha</label>
          <div className="password-field">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Digite sua senha"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
            >
              {showPassword ? <IconEyeOff /> : <IconEye />}
            </button>
          </div>
        </div>

        <div className="login-forgot">
          <Link to="/esqueci-senha" state={{ email: email.trim() }}>
            Esqueci minha senha
          </Link>
        </div>

        <label className="remember-me-row">
          <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
          Lembrar meu email
        </label>

        <button className="login-submit" type="submit" disabled={submitting}>
          {submitting ? 'Entrando...' : 'Entrar'}
        </button>
      </form>

      <div className="login-hint">
        Não tem conta?{' '}
        <Link to="/register" state={location.state}>
          Criar conta
        </Link>
      </div>
    </AuthShell>
  );
}
