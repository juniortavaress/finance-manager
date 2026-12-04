// Avisos (toasts) de sucesso, erro e informação: provider e hook useToast.
// Usado por: vários arquivos (38 no total)

import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { IconCheck, IconAlert, IconClock } from '../../components/icons/index';

const ToastContext = createContext(null);

const AUTO_DISMISS_MS = 4000;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);
  const lastShown = useRef({});

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (type, message) => {
      // Mensagem igual em sequencia (ex.: erro mostrado por dois caminhos) aparece uma vez so.
      const now = Date.now();
      const key = `${type}:${message}`;
      if (now - (lastShown.current[key] || 0) < 1000) return;
      lastShown.current[key] = now;
      const id = nextId.current++;
      setToasts((prev) => [...prev, { id, type, message }]);
      setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
    },
    [dismiss]
  );

  const showSuccess = useCallback((message) => push('success', message), [push]);
  const showError = useCallback((message) => push('error', message), [push]);
  const showInfo = useCallback((message) => push('info', message), [push]);

  const icons = { success: <IconCheck />, error: <IconAlert />, info: <IconClock /> };

  return (
    <ToastContext.Provider value={{ showSuccess, showError, showInfo }}>
      {children}
      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <span className="toast-icon">{icons[t.type]}</span>
            <span className="toast-message">{t.message}</span>
            <button className="toast-close" onClick={() => dismiss(t.id)} aria-label="Fechar">
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast deve ser usado dentro de ToastProvider');
  return ctx;
}
