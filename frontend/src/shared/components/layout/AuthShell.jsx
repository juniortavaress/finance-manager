// Moldura das telas de entrada (login, cadastro e convite): painel da marca ao lado e o cartão do formulário.
// Usado por:
//   - pages/auth/accept-invite/Invite.jsx
//   - pages/auth/login/Login.jsx
//   - pages/auth/register/Register.jsx

import { IconBank, IconTrendUp, IconUsers } from '../icons/index';

const Logo = () => (
  <svg className="logo" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="1" y="1" width="38" height="38" rx="10" fill="#0F5C5C" />
    <circle cx="20" cy="20" r="11.5" stroke="#EEF2F0" strokeWidth="2" />
    <circle cx="20" cy="20" r="2.6" fill="#C0912F" />
    <line x1="20" y1="20" x2="20" y2="11.3" stroke="#EEF2F0" strokeWidth="2" strokeLinecap="round" />
    <line x1="20" y1="20" x2="26" y2="23.2" stroke="#C0912F" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const Brand = ({ className = '' }) => (
  <div className={`login-brand ${className}`}>
    <Logo />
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
        <div className="auth-foot">Seus dados ficam só com você.</div>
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
