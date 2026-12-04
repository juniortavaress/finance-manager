// Tema claro/escuro/sistema: leitura, aplicação e escuta da preferência.
// Usado por:
//   - app/main.jsx
//   - pages/settings/components/PreferencesSection.jsx

const THEME_KEY = 'atmos_theme';
export const THEME_OPTIONS = ['claro', 'escuro', 'auto'];

export function getThemePref() {
  const saved = localStorage.getItem(THEME_KEY);
  return THEME_OPTIONS.includes(saved) ? saved : 'auto';
}

function resolve(pref) {
  if (pref === 'auto') return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  return pref;
}

export function applyTheme(pref = getThemePref()) {
  const theme = resolve(pref);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'escuro' ? '#0f1716' : '#f1f3ef');
}

export function setThemePref(pref) {
  localStorage.setItem(THEME_KEY, pref);
  applyTheme(pref);
}

// No modo automatico acompanha a troca do sistema em tempo real.
export function watchSystemTheme() {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getThemePref() === 'auto') applyTheme('auto');
  });
}
