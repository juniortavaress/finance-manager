// Tela "Confira seu e-mail" depois do cadastro (ou de tentar entrar sem confirmar), com reenvio do link.
// Usado por:
//   - pages/auth/login/Login.jsx
//   - pages/auth/register/Register.jsx

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../../../api/resources';
import { useToast } from '../../ui/toast/ToastContext';
import AuthNotice from './AuthNotice';

const COOLDOWN = 30;

export default function CheckEmailNotice({ email, next, onBack }) {
  const { showSuccess, showError } = useToast();
  const [wait, setWait] = useState(COOLDOWN);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function resend() {
    setWait(COOLDOWN);
    try {
      await authApi.resendVerification(email, next);
      showSuccess('Enviamos o link de novo.');
    } catch (err) {
      showError(err.message || 'Não foi possível reenviar agora.');
    }
  }

  return (
    <AuthNotice
      title="Confira seu e-mail"
      actions={
        <>
          <button type="button" className="auth-link-btn" onClick={resend} disabled={wait > 0}>
            {wait > 0 ? `Reenviar e-mail em ${wait}s` : 'Reenviar e-mail'}
          </button>
          {onBack ? (
            <button type="button" className="auth-link-btn" onClick={onBack}>
              Voltar
            </button>
          ) : (
            <Link className="auth-link-btn" to="/login">
              Voltar para o login
            </Link>
          )}
        </>
      }
    >
      Mandamos um link para <b>{email}</b>. Abra o e-mail e clique em <b>Confirmar e-mail</b> para entrar. Se não
      encontrar, olhe também no spam.
    </AuthNotice>
  );
}
