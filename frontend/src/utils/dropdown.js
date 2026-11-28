// Com uma lista suspensa aberta, o ESC fecha so' a lista: sem o stopPropagation
// o evento chegaria ao ModalShell e fecharia o modal inteiro junto.
export function closeOnEscape(open, close) {
  return (e) => {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
}
