import { useEffect, useRef, useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** Runs `callback` each time the internet connection comes back. */
export function useOnReconnect(callback: () => void): void {
  const ref = useRef(callback);
  ref.current = callback;
  useEffect(() => {
    const handle = () => ref.current();
    window.addEventListener("online", handle);
    return () => window.removeEventListener("online", handle);
  }, []);
}