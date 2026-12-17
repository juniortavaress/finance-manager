// Página /confirmar-email: aberta pelo link do e-mail de cadastro; confirma a conta e já entra.
// Usado por: app/App.jsx

import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import AuthShell from '../../../shared/components/layout/AuthShell';
import AuthNotice from '../../../shared/components/layout/AuthNotice';
import { IconAlert, IconMail } from '../../../shared/components/icons/index';
import { authApi } from '../../../api/resources';
import { useAuth } from '../../../shared/auth/AuthContext';

// So caminhos do proprio app (o link do e-mail nao pode mandar para outro site).
const safeNext = (path) => (path && path.startsWith('/') && !path.startsWith('//') ? path : '/');

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const { startSession } = useAuth();
  const [state, setState] = useState({ status: 'loading' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    authApi
      .verifyEmail(params.get('token'))
      .then((data) => {
        // Cadastro feito a partir de um convite: ao voltar pelo e-mail, entra no grupo sozinho (ver Invite.jsx).
        const next = safeNext(params.get('next'));
        if (next.startsWith('/convite/')) sessionStorage.setItem(`atmos_auto_invite:${next}`, '1');
        startSession(data);
        setState({ status: 'ok' });
      })
      .catch((err) => setState({ status: 'error', message: err.message }));
  }, [params, startSession]);

  if (state.status === 'ok') {
    return <Navigate to={safeNext(params.get('next'))} replace state={{ welcome: true }} />;
  }

  return (
    <AuthShell>
      {state.status === 'loading' ? (
        <AuthNotice icon={IconMail} title="Confirmando seu e-mail...">
          Só um instante.
        </AuthNotice>
      ) : (
        <AuthNotice
          icon={IconAlert}
          title="Link inválido"
          actions={
            <Link className="login-submit" to="/register">
              Fazer o cadastro de novo
            </Link>
          }
        >
          {state.message || 'Este link de confirmação expirou ou não vale mais.'}
        </AuthNotice>
      )}
    </AuthShell>
  );
}
