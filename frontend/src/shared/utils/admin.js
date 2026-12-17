// Textos da área de administração: papéis, situação da conta, ações do registro e "visto há".
// Usado por:
//   - pages/admin/audit-log/AuditLog.jsx
//   - pages/admin/overview/AdminOverview.jsx
//   - pages/admin/users/AdminUsers.jsx
//   - shared/ui/modals/admin/AdminUserModal.jsx

export const ROLE_LABELS = {
  admin: 'Admin',
  user_l1: 'Usuário L1',
};

export const ROLE_OPTIONS = [
  { value: 'user_l1', label: 'Usuário L1', hint: 'Usa o app normalmente.' },
  { value: 'admin', label: 'Admin', hint: 'Também acessa a área de administração.' },
];

export const STATUS_LABELS = {
  active: 'Ativo',
  inactive: 'Inativo',
  blocked: 'Bloqueado',
};

const EVENT_TYPES = { split: 'Desdobramento/Grupamento', merger: 'Incorporação' };

/** Frase de uma linha do registro de ações, sem o nome de quem fez. */
export function describeAction(entry) {
  const d = entry.details || {};
  const target = entry.target?.name || d.name || 'usuário';
  switch (entry.action) {
    case 'user.block':
      return d.reason ? `bloqueou ${target}: “${d.reason}”` : `bloqueou ${target}`;
    case 'user.unblock':
      return `desbloqueou ${target}`;
    case 'user.role':
      return `mudou ${target} de ${ROLE_LABELS[d.before] || d.before} para ${ROLE_LABELS[d.after] || d.after}`;
    case 'user.logout_all':
      return `desconectou ${target} de todos os aparelhos`;
    case 'user.delete':
      return `excluiu a conta de ${target}`;
    case 'market_event.create':
      return `registrou ${EVENT_TYPES[d.type] || 'evento'} de ${d.target_code}${d.source_code ? ` (origem ${d.source_code})` : ''}`;
    case 'market_event.delete':
      return `removeu ${EVENT_TYPES[d.type] || 'evento'} de ${d.target_code}`;
    default:
      return entry.action;
  }
}

export const ACTION_FILTERS = [
  { value: '', label: 'Todas' },
  { value: 'user.block', label: 'Bloqueios' },
  { value: 'user.unblock', label: 'Desbloqueios' },
  { value: 'user.role', label: 'Papéis' },
  { value: 'user.logout_all', label: 'Desconexões' },
  { value: 'user.delete', label: 'Exclusões' },
  { value: 'market_event', label: 'Eventos' },
];

/** "agora", "há 12 min", "há 3 h", "ontem", "há 5 dias" ou a data. */
export function timeAgo(iso) {
  if (!iso) return 'nunca';
  const date = new Date(iso);
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 2) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Data e hora curtas: "17 dez 2026, 14:05". */
export function dateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Variação entre períodos, em %; null sem base. */
export function variation(current, previous) {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}
