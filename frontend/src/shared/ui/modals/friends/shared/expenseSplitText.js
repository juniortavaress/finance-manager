// Textos e contas da divisão de despesa: modos, ajuda de cada modo, conferência da soma e resumo de quem deve.
// Usado por:
//   - shared/ui/modals/friends/shared/ExpenseSplitParts.jsx
//   - shared/ui/modals/friends/shared/SharedExpenseModal.jsx

export const MODES = [
  ['equal', 'Igual'],
  ['shares', 'Cotas'],
  ['percent', '%'],
  ['value', 'Valores'],
  ['adjust', 'Ajustes'],
  ['items', 'Itens'],
];

export const HELP = {
  equal: 'O valor é dividido por igual entre quem está marcado.',
  shares: 'Cada pessoa tem cotas: quem consumiu mais (ou levou mais gente) fica com mais cotas.',
  percent: 'Defina a porcentagem de cada um. A soma precisa dar 100%.',
  value: 'Informe o valor exato de cada um. Só salva quando a soma bate com o total, ao centavo.',
  adjust: 'Divide por igual e depois soma ou tira um valor de quem pediu algo a mais (ou a menos).',
  items: 'Cada item é dividido só entre quem consumiu. Taxa de serviço e gorjeta entram proporcionais ao que cada um consumiu.',
};

export const toCents = (v) => Math.round((Number(v) || 0) * 100);

/** Mensagem da conferência da divisão (ex.: "Faltam 10% para fechar 100%") e o valor ao lado. */
export function splitCheck({ result, splitOk, total, sumParts, money }) {
  let chkMsg = 'Divisão confere com o total';
  let chkVal = money(sumParts);
  if (!splitOk) {
    chkVal = '';
    if (total <= 0) chkMsg = 'Informe o valor da despesa';
    else if (result.error === 'vazio') chkMsg = 'Marque pelo menos uma pessoa';
    else if (result.error === 'pct') {
      chkMsg = result.diff > 0 ? `Faltam ${result.diff}% para fechar 100%` : `Passou ${-result.diff}% de 100%`;
      chkVal = `${100 - result.diff}%`;
    } else if (result.error === 'val') {
      chkMsg = result.diff > 0 ? 'Falta distribuir' : 'Passou do total em';
      chkVal = money(Math.abs(result.diff));
    } else if (result.error === 'item') chkMsg = result.diff < 0 ? 'Os itens passam do total' : 'Tem item sem valor ou sem ninguém marcado';
    else if (result.error === 'ajuste') chkMsg = 'Os ajustes passam do total';
    else chkMsg = 'Não foi possível dividir';
  }
  return { chkMsg, chkVal };
}

/** Frase final: quanto você adianta, sua parte e quem deve a quem. */
export function splitSummary({ ok, myPaid, myPart, money }) {
  if (!ok) return 'Ajuste a divisão para ver quanto fica para cada um.';
  const bal = myPaid - myPart;
  if (bal > 0) return `Você adianta ${money(myPaid)}, sua parte é ${money(myPart)} e os outros te devem ${money(bal)}.`;
  if (bal < 0) return `Sua parte é ${money(myPart)} e você deve ${money(-bal)} a quem pagou.`;
  return `Sua parte é ${money(myPart)} e você já pagou tudo o que lhe cabe.`;
}
