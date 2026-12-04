// Atalhos do botao "+" global na area de Amigos: o botao fica no layout e a
// pagina de Amigos e quem abre os modais, entao falam por este canal.
const listeners = new Set();

export function emitFriendsAction(action) {
  listeners.forEach((listener) => listener(action));
}

export function onFriendsAction(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
