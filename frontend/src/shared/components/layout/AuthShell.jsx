// Moldura das telas de entrada (login, cadastro e convite): painel da marca ao lado e o cartão do formulário.
// Usado por:
//   - pages/auth/accept-invite/Invite.jsx
//   - pages/auth/forgot-password/ForgotPassword.jsx
//   - pages/auth/login/Login.jsx
//   - pages/auth/register/Register.jsx
//   - pages/auth/reset-password/ResetPassword.jsx
//   - pages/auth/verify-email/VerifyEmail.jsx

import { IconBank, IconTrendUp, IconUsers } from '../icons/index';
import BrandLogo from './BrandLogo';

const Brand = ({ className = '' }) => (
  <div className={`login-brand ${className}`}>
    <BrandLogo />
    <div>
      <div className="wordmark">Atmos</div>
      <span className="sub">gestão financeira</span>
    </div>
  </div>
);

const POINTS = [
  [IconBank, 'Contas, cartões, recorrentes e parcelas organizados por mês.'],
  [IconUsers, 'Divida despesas com amigos e acerte as contas sem planilha.'],
  [IconTrendUp, 'Acompanhe investimentos e dividendos junto com o resto.'],
];

/**
 * Desktop: painel escuro com a marca + cartao do formulario. Celular: so o cartao, com a marca no topo.
 * `center` centraliza o texto do cartao (usado no convite).
 */
export default function AuthShell({ children, center = false }) {
  return (
    <div className="login-shell">
      <aside className="auth-side">
        <Brand />
        <div className="auth-pitch">
          <h2>Suas finanças, num lugar só.</h2>
          <ul>
            {POINTS.map(([Icon, text]) => (
              <li key={text}>
                <span>
                  <Icon />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <div className="auth-foot">Atmos · finanças pessoais sem complicação.</div>
      </aside>
      <main className="auth-main">
        <div className="login-card" style={center ? { textAlign: 'center' } : undefined}>
          <Brand className="auth-brand-m" />
          {children}
        </div>
      </main>
    </div>
  );
}
