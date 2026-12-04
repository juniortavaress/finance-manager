// Ponte entre o botão "+" do layout e as telas de Amigos (eventos de ação).
// Usado por:
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx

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
