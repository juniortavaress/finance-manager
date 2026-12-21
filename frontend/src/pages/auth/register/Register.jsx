// Página de cadastro de novo usuário (/register).
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useState } from 'react';
import { useLocation, Navigate, Link } from 'react-router-dom';
import AuthShell from '../../../shared/components/layout/AuthShell';
import CheckEmailNotice from '../../../shared/components/layout/CheckEmailNotice';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { useFormError } from '../../../shared/hooks/useFormError';

export default function Register() {
  const { register, isAuthenticated, loading } = useAuth();
  const { showError } = useToast();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [, setError] = useFormError();
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState('');

  if (!loading && isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('As senhas nao coincidem');
      return;
    }

    setSubmitting(true);
    try {
      await register({ name: name.trim(), email: email.trim(), password, next: from });
      setSentTo(email.trim());
    } catch (err) {
      const message = err.message || 'Nao foi possivel criar a conta';
      setError(message);
      showError(message);
    } finally {
      setSubmitting(false);
    }
  }

  if (sentTo) {
    return (
      <AuthShell>
        <CheckEmailNotice email={sentTo} next={from} onBack={() => setSentTo('')} />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="login-title">Criar conta</div>
      <div className="login-subtitle">Comece a organizar suas finanças</div>

      <form className="login-form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="name">Nome</label>
          <input
            id="name"
            type="text"
            placeholder="Seu nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            placeholder="voce@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Senha</label>
          <input
            id="password"
            type="password"
            placeholder="Digite sua senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
          />
        </div>
        <div className="field">
          <label htmlFor="confirmPassword">Confirmar senha</label>
          <input
            id="confirmPassword"
            type="password"
            placeholder="Confirme sua senha"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={8}
          />
        </div>
        <button className="login-submit" type="submit" disabled={submitting}>
          {submitting ? 'Criando conta...' : 'Criar conta'}
        </button>
      </form>

      <div className="login-hint">
        Já tem uma conta?{' '}
        <Link to="/login" state={location.state}>
          Entrar
        </Link>
      </div>
    </AuthShell>
  );
}
