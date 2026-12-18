// Diz se uma media query do CSS vale agora (ex.: celular) e acompanha quando muda.
// Usado por: pages/dashboard/components/LeftoverHistoryCard.jsx

import { useCallback, useSyncExternalStore } from 'react';

export function useMediaQuery(query) {
  const subscribe = useCallback(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    [query]
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
