// Auxiliares visuais da área de Amigos: iniciais, cores de avatar, saldos e períodos.
// Usado por: vários arquivos (11 no total)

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

// Saldos por moeda de uma pessoa (positivo = ela me deve), sem os zerados.
export function personBalances(friend) {
  const map = friend.balances || (friend.balance ? { BRL: friend.balance } : {});
  return Object.entries(map)
    .filter(([, v]) => Math.abs(v) >= 0.005)
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => (a.currency === 'BRL' ? -1 : b.currency === 'BRL' ? 1 : a.currency.localeCompare(b.currency)));
}

export function personState(friend) {
  const list = personBalances(friend);
  if (list.length === 0) return 'quite';
  return list.some((b) => b.amount > 0) ? 'recebe' : 'deve';
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// "12 a 16 nov", "29 dez a 02 jan", "jan 2027"; sem periodo, "contínuo".
export function periodLabel(start, end) {
  if (!start && !end) return 'contínuo';
  const parse = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return { y, m: m - 1, d };
  };
  const a = start ? parse(start) : null;
  const b = end ? parse(end) : null;
  const dd = (n) => String(n).padStart(2, '0');
  if (a && !b) return `a partir de ${dd(a.d)} ${MONTHS[a.m]}`;
  if (!a && b) return `até ${dd(b.d)} ${MONTHS[b.m]}`;
  if (a.y === b.y && a.m === b.m) return a.d === b.d ? `${dd(a.d)} ${MONTHS[a.m]}` : `${dd(a.d)} a ${dd(b.d)} ${MONTHS[a.m]}`;
  return `${dd(a.d)} ${MONTHS[a.m]} a ${dd(b.d)} ${MONTHS[b.m]}`;
}
