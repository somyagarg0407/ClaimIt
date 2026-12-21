import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * Lightweight numeric counter inspired by React Bits CountUp.
 * Respects `prefers-reduced-motion` by displaying the target immediately.
 */
function CountUp({ to = 0, duration = 550, className }) {
  const prefersReduced = useReducedMotion();
  const target = Number.isFinite(Number(to)) ? Number(to) : 0;
  const [displayValue, setDisplayValue] = useState(() =>
    prefersReduced ? target : 0
  );

  useEffect(() => {
    if (prefersReduced || duration <= 0) {
      setDisplayValue(target);
      return undefined;
    }

    let frameId = null;
    const startVal = 0;
    const startTime = performance.now();

    function tick(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out for calm, restrained settle
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + (target - startVal) * eased);
      setDisplayValue(next);

      if (progress < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    frameId = window.requestAnimationFrame(tick);
    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, [target, duration, prefersReduced]);

  return (
    <span className={className}>
      {displayValue.toLocaleString("en-IN")}
    </span>
  );
}

export { CountUp };
