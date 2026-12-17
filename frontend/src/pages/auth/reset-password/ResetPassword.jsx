// Página /redefinir-senha: aberta pelo link do e-mail; cria a senha nova e já entra.
// Usado por: app/App.jsx

import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthShell from '../../../shared/components/layout/AuthShell';
import { authApi } from '../../../api/resources';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useToast } from '../../../shared/ui/toast/ToastContext';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { startSession } = useAuth();
  const { showSuccess, showError } = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (password !== confirm) {
      showError('As senhas não coincidem');
      return;
    }
    setSubmitting(true);
    try {
      const data = await authApi.resetPassword(params.get('token'), password);
      startSession(data);
      showSuccess('Senha nova salva. As outras sessões foram encerradas.');
      navigate('/', { replace: true });
    } catch (err) {
      showError(err.message || 'Não foi possível salvar a senha.');
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <div className="login-title">Criar senha nova</div>
      <div className="login-subtitle">Depois de salvar, você entra direto</div>

      <form className="login-form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="password">Senha nova</label>
          <input
            id="password"
            type="password"
            placeholder="Pelo menos 8 caracteres"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="confirm">Confirmar senha</label>
          <input
            id="confirm"
            type="password"
            placeholder="Repita a senha"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={8}
          />
        </div>
        <button className="login-submit" type="submit" disabled={submitting}>
          {submitting ? 'Salvando...' : 'Salvar senha'}
        </button>
      </form>

      <div className="login-hint">
        O link expirou? <Link to="/esqueci-senha">Pedir outro</Link>
      </div>
    </AuthShell>
  );
}
