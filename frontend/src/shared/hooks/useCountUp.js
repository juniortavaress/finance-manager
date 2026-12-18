// Número que corre até o valor novo (ao aparecer e a cada mudança), para os totais da tela.
// Usado por: shared/components/charts/AnimatedNumber.jsx

import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from './useReducedMotion';

const easeOutCubic = (t) => 1 - (1 - t) ** 3;

export function useCountUp(value, duration = 700) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? target : 0));
  const fromRef = useRef(shown);

  useEffect(() => {
    if (prefersReducedMotion()) {
      fromRef.current = target;
      setShown(target);
      return undefined;
    }
    const from = fromRef.current;
    if (from === target) return undefined;
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const v = from + (target - from) * easeOutCubic(t);
      fromRef.current = v;
      setShown(t === 1 ? target : v);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return shown;
}
