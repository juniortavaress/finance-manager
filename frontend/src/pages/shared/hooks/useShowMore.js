import { useState } from 'react';

// Quantas linhas mostrar de uma lista que ja' veio inteira. A contagem vale para
// `key` (o que esta' sendo listado) e volta ao inicio quando ela muda.
export function useShowMore(key, step) {
  const [state, setState] = useState({ key: '', count: step });
  const count = state.key === key ? state.count : step;
  return [count, () => setState({ key, count: count + step })];
}
