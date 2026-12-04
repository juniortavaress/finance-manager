// Cálculo das formas de dividir uma despesa, tudo em centavos.
// Usado por: shared/ui/modals/friends/shared/SharedExpenseModal.jsx

// Calculo das formas de dividir uma despesa, tudo em CENTAVOS (inteiros) para
// nunca sobrar nem faltar um centavo. O backend valida de novo no envio.

/** Reparte `total` (centavos) na proporcao dos pesos; o resto vai para os maiores restos. */
export function allocate(total, weights) {
  const ids = Object.keys(weights);
  const sum = ids.reduce((s, id) => s + weights[id], 0);
  if (ids.length === 0 || sum <= 0) return {};
  const out = {};
  const rest = [];
  let given = 0;
  ids.forEach((id) => {
    const exact = (total * weights[id]) / sum;
    out[id] = Math.floor(exact);
    given += out[id];
    rest.push([id, exact - out[id]]);
  });
  rest.sort((a, b) => b[1] - a[1]);
  for (let i = 0; i < total - given; i += 1) out[rest[i % rest.length][0]] += 1;
  return out;
}

const equalWeights = (ids) => Object.fromEntries(ids.map((id) => [id, 1]));

/**
 * Calcula as partes. `state`: { shares:{id:cotas}, percent:{id:%}, values:{id:centavos},
 * adjust:{id:centavos}, items:[{name,cents,ids}] }.
 * Devolve { parts: {id:centavos}|null, error: ''|'vazio'|'pct'|'val'|'item'|'ajuste', diff }.
 */
export function computeSplit(mode, total, ids, state) {
  if (!ids.length) return { parts: null, error: 'vazio', diff: 0 };
  if (mode === 'equal') return { parts: allocate(total, equalWeights(ids)), error: '', diff: 0 };
  if (mode === 'shares') {
    const w = Object.fromEntries(ids.map((id) => [id, state.shares[id] || 1]));
    return { parts: allocate(total, w), error: '', diff: 0 };
  }
  if (mode === 'percent') {
    const sum = ids.reduce((s, id) => s + (state.percent[id] || 0), 0);
    if (sum !== 100) return { parts: null, error: 'pct', diff: 100 - sum };
    const w = Object.fromEntries(ids.map((id) => [id, state.percent[id] || 0]));
    return { parts: allocate(total, w), error: '', diff: 0 };
  }
  if (mode === 'value') {
    const sum = ids.reduce((s, id) => s + (state.values[id] || 0), 0);
    if (sum !== total) return { parts: null, error: 'val', diff: total - sum };
    return { parts: Object.fromEntries(ids.map((id) => [id, state.values[id] || 0])), error: '', diff: 0 };
  }
  if (mode === 'adjust') {
    const adj = ids.reduce((s, id) => s + (state.adjust[id] || 0), 0);
    const base = allocate(total - adj, equalWeights(ids));
    const parts = Object.fromEntries(ids.map((id) => [id, (base[id] || 0) + (state.adjust[id] || 0)]));
    if (Object.values(parts).some((v) => v < 0) || total - adj < 0) return { parts: null, error: 'ajuste', diff: 0 };
    return { parts, error: '', diff: 0 };
  }
  if (mode === 'items') {
    const items = state.items.filter((it) => it.cents > 0);
    const itemsTotal = items.reduce((s, it) => s + it.cents, 0);
    const fee = total - itemsTotal;
    if (items.length === 0 || fee < 0) return { parts: null, error: 'item', diff: fee };
    if (items.some((it) => !it.ids.some((id) => ids.includes(id)))) return { parts: null, error: 'item', diff: fee };
    const consumed = Object.fromEntries(ids.map((id) => [id, 0]));
    items.forEach((it) => {
      const who = it.ids.filter((id) => ids.includes(id));
      const split = allocate(it.cents, equalWeights(who));
      who.forEach((id) => {
        consumed[id] += split[id];
      });
    });
    const feeParts = fee > 0 ? allocate(fee, Object.fromEntries(Object.entries(consumed).filter(([, v]) => v > 0))) : {};
    return { parts: Object.fromEntries(ids.map((id) => [id, consumed[id] + (feeParts[id] || 0)])), error: '', diff: fee };
  }
  return { parts: null, error: 'vazio', diff: 0 };
}
