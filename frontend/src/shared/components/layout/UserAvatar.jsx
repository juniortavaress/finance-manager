// Foto de perfil do usuário; sem foto (ou se ela não carregar), mostra as iniciais do nome.
// Usado por:
//   - pages/admin/audit-log/AuditLog.jsx
//   - pages/admin/overview/AdminOverview.jsx
//   - pages/admin/users/AdminUsers.jsx
//   - pages/settings/Settings.jsx
//   - shared/components/layout/Sidebar.jsx
//   - shared/ui/modals/admin/AdminUserModal.jsx

import { useState } from 'react';

function initials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

export default function UserAvatar({ name, url, className }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const showPhoto = url && failedUrl !== url;
  return (
    <div className={`${className}${showPhoto ? ' has-photo' : ''}`}>
      {showPhoto ? <img src={url} alt="" onError={() => setFailedUrl(url)} /> : initials(name)}
    </div>
  );
}
