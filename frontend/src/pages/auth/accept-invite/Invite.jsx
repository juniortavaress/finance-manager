// Página /convite/:kind/:token: aceitar convite de amizade ou de grupo.
// Usado por: app/App.jsx

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { friendsApi, groupsApi } from '../../../api/resources';
import AuthShell from '../../../shared/components/layout/AuthShell';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useToast } from '../../../shared/ui/toast/ToastContext';

/**
 * Pagina publica aberta pelos links de convite (`/convite/grupo/:token` e
 * `/convite/amigo/:token`). Quem ja tem conta aceita direto; quem nao tem e'
 * levado a entrar ou criar conta e volta para ca para concluir.
 */
export default function Invite() {
  const { kind, token } = useParams();
  const isGroup = kind === 'grupo';
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, loading } = useAuth();
  const { showError, showSuccess } = useToast();
  const [info, setInfo] = useState(null);
  const [invalid, setInvalid] = useState(false);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const request = isGroup ? groupsApi.previewInvite(token) : friendsApi.previewLink(token);
    request.then(setInfo).catch(() => setInvalid(true));
  }, [isGroup, token]);

  // Quem veio do login/cadastro deste convite entra no grupo sozinho (sem o clique extra).
  const autoKey = `atmos_auto_invite:${location.pathname}`;
  const autoTried = useRef(false);
  useEffect(() => {
    if (loading || !isAuthenticated || !info || autoTried.current) return;
    if (sessionStorage.getItem(autoKey) !== '1') return;
    autoTried.current = true;
    sessionStorage.removeItem(autoKey);
    accept();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, isAuthenticated, info]);

  async function accept() {
    setWorking(true);
    try {
      if (isGroup) {
        const res = await groupsApi.joinByInvite(token);
        showSuccess('Você entrou no grupo.');
        navigate(`/amigos/grupos/${res.group.id}`, { replace: true });
      } else {
        const res = await friendsApi.acceptLink(token);
        showSuccess('Vocês agora são amigos.');
        navigate(`/amigos/${res.friend.id}`, { replace: true });
      }
    } catch (err) {
      showError(err.message || 'Não foi possível aceitar o convite.');
    } finally {
      setWorking(false);
    }
  }

  const from = { from: { pathname: location.pathname } };
  const markAuto = () => sessionStorage.setItem(autoKey, '1');
  const inviter = info?.inviter?.name;

  return (
    <AuthShell center>
      {invalid && (
        <>
          <div className="login-title">Convite indisponível</div>
          <div className="login-subtitle">Este link expirou ou foi desligado. Peça um novo para quem te convidou.</div>
          <Link className="login-submit" to="/" style={{ display: 'block', marginTop: 20, textDecoration: 'none' }}>
            Ir para o Atmos
          </Link>
        </>
      )}
      {info && !invalid && (
        <>
          {isGroup && (
            <div
              style={{
                width: 56,
                height: 56,
                margin: '0 auto 14px',
                borderRadius: 12,
                fontSize: 26,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: info.group.color_hex,
              }}
            >
              {info.group.icon}
            </div>
          )}
          <div className="login-title">{isGroup ? info.group.name : `${inviter} quer ser seu amigo`}</div>
          <div className="login-subtitle">
            {isGroup
              ? `${inviter} convidou você para dividir as contas deste grupo (${info.group.member_count} ${info.group.member_count === 1 ? 'pessoa' : 'pessoas'}).`
              : 'Aceite para dividir despesas e acertar contas pelo Atmos.'}
          </div>
          {!loading && isAuthenticated && (
            <button
              type="button"
              className="login-submit"
              style={{ marginTop: 22 }}
              onClick={accept}
              disabled={working}
            >
              {working ? 'Entrando...' : isGroup ? 'Entrar no grupo' : 'Aceitar convite'}
            </button>
          )}
          {!loading && !isAuthenticated && (
            <>
              {isGroup && (
                <ol className="invite-steps">
                  <li>
                    <b>1</b>Crie sua conta, ou entre se já tiver uma.
                  </li>
                  <li>
                    <b>2</b>Você entra no grupo sozinho e vira amigo de todo mundo que está nele.
                  </li>
                </ol>
              )}
              <Link
                className="login-submit"
                to="/register"
                state={from}
                onClick={markAuto}
                style={{ display: 'block', marginTop: 22, textDecoration: 'none' }}
              >
                {isGroup ? 'Criar conta e entrar no grupo' : 'Criar conta e aceitar'}
              </Link>
              <Link className="login-ghost" to="/login" state={from} onClick={markAuto}>
                Já tenho conta
              </Link>
            </>
          )}
        </>
      )}
    </AuthShell>
  );
}
