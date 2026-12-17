// Página /esqueci-senha: pede o e-mail e manda o link para criar uma senha nova.
// Usado por: app/App.jsx

import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AuthShell from '../../../shared/components/layout/AuthShell';
import AuthNotice from '../../../shared/components/layout/AuthNotice';
import { authApi } from '../../../api/resources';
import { useToast } from '../../../shared/ui/toast/ToastContext';

export default function ForgotPassword() {
  const location = useLocation();
  const { showError } = useToast();
  const [email, setEmail] = useState(location.state?.email || '');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await authApi.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      showError(err.message || 'Não foi possível enviar agora.');
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthShell>
        <AuthNotice
          title="Confira seu e-mail"
          actions={
            <Link className="auth-link-btn" to="/login">
              Voltar para o login
            </Link>
          }
        >
          Se existir uma conta com <b>{email.trim()}</b>, ela recebe em instantes um link para criar uma senha nova. O
          link vale por 1 hora.
        </AuthNotice>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="login-title">Esqueci minha senha</div>
      <div className="login-subtitle">Mandamos um link para você criar uma senha nova</div>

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
        <button className="login-submit" type="submit" disabled={submitting}>
          {submitting ? 'Enviando...' : 'Enviar link'}
        </button>
      </form>

      <div className="login-hint">
        Lembrou? <Link to="/login">Entrar</Link>
      </div>
    </AuthShell>
  );
}
