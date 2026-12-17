import { useEffect, useRef, useState } from 'react';

const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove'] as const;
const WARN_MS = 60_000;
const KEY = 'gs.console.lastActivity';

/**
 * Signs the console out after `minutes` without interaction. Activity in any
 * open console tab counts (shared through localStorage), and a one-minute
 * warning is shown first. The API enforces the same limit on token refresh.
 */
export function useIdleLogout(minutes: number | undefined, onTimeout: () => void) {
  const [warning, setWarning] = useState(false);
  const timeout = useRef(onTimeout);
  timeout.current = onTimeout;

  useEffect(() => {
    if (!minutes) return;
    const limit = minutes * 60_000;
    const stamp = () => {
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* storage unavailable: this tab still tracks itself */
      }
      local = Date.now();
    };
    let local = Date.now();
    let last = 0;
    const onActivity = () => {
      // Throttle writes; mousemove fires constantly.
      if (Date.now() - last < 5_000) return;
      last = Date.now();
      stamp();
      setWarning(false);
    };
    stamp();
    EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const timer = setInterval(() => {
      let shared = local;
      try {
        shared = Math.max(local, Number(localStorage.getItem(KEY) ?? 0));
      } catch {
        /* ignore */
      }
      const idle = Date.now() - shared;
      if (idle >= limit) {
        clearInterval(timer);
        timeout.current();
      } else {
        setWarning(idle >= limit - WARN_MS);
      }
    }, 5_000);
    return () => {
      clearInterval(timer);
      EVENTS.forEach((e) => window.removeEventListener(e, onActivity));
    };
  }, [minutes]);

  return {
    warning,
    stayActive: () => {
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
      setWarning(false);
    },
  };
}
