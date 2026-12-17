// Aviso das telas de entrada (ex.: "Confira seu e-mail"): ícone, título, texto e ações.
// Usado por:
//   - pages/auth/forgot-password/ForgotPassword.jsx
//   - pages/auth/verify-email/VerifyEmail.jsx
//   - shared/components/layout/CheckEmailNotice.jsx

import { IconMail } from '../icons/index';

export default function AuthNotice({ icon: Icon = IconMail, title, children, actions }) {
  return (
    <div className="auth-notice">
      <span className="auth-notice-ico">
        <Icon />
      </span>
      <div className="login-title">{title}</div>
      <div className="auth-notice-text">{children}</div>
      {actions && <div className="auth-notice-actions">{actions}</div>}
    </div>
  );
}
