// Datas no fuso local do usuário (hoje, ISO local, intervalo do mês).
// Usado por: vários arquivos (22 no total)

// Datas no fuso LOCAL do usuario. `new Date().toISOString()` devolve a data em
// UTC - depois das 21h em Brasilia ja e "amanha", o que gravava lancamentos
// com a data errada e marcava faturas como atrasadas antes da hora.

const pad = (n) => String(n).padStart(2, '0');

export function toLocalIso(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localIsoDate() {
  return toLocalIso(new Date());
}

// Primeiro e ultimo dia de um mes 'AAAA-MM'.
export function monthRange(ym) {
  const [year, month] = ym.split('-').map(Number);
  return { from: `${ym}-01`, to: toLocalIso(new Date(year, month, 0)) };
}
