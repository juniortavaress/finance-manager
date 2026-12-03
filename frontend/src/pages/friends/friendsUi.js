// Pequenos helpers visuais da area de Amigos.
const AVATAR_COLORS = [
  ['#e4eeec', '#0f5c5c'],
  ['#f6ecd6', '#8a6a1c'],
  ['#f5e4df', '#a6432c'],
  ['#e2ebf0', '#3d6e82'],
  ['#ece6f7', '#6b46c1'],
  ['#e6ebe6', '#5c6d6a'],
];

export function initials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

export function avatarColors(id) {
  const key = String(id || '');
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

// Saldo de uma pessoa: positivo = ela me deve.
export function balanceView(v) {
  if (v > 0) return { state: 'recebe', color: 'var(--teal)', label: 'te deve' };
  if (v < 0) return { state: 'deve', color: 'var(--brick)', label: 'você deve' };
  return { state: 'quite', color: 'var(--ink-faint)', label: 'nada pendente' };
}
