// Detecta uso do teclado para mostrar o contorno de foco só para quem navega por ele.
// Usado por: app/main.jsx

// O navegador passa a contornar o botao clicado assim que qualquer tecla e'
// apertada (um atalho, por exemplo). Aqui se marca quem esta' navegando pelo
// teclado, com Tab, e so' para esse o contorno aparece (ver theme.css).
export function trackKeyboardNav() {
  const root = document.documentElement;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') root.classList.add('keyboard-nav');
  });
  document.addEventListener('pointerdown', () => root.classList.remove('keyboard-nav'), true);
}
