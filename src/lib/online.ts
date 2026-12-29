import { useSyncExternalStore } from 'react';
import { useDb } from './db';

const subscribe = (fn: () => void) => {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
};

/** False when the phone has no connection at all (wifi off, airplane mode). */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);

/** What browsers say when a request never reached the server (Chrome, Safari, Firefox). */
export const isNetworkError = (message: string) => /failed to fetch|load failed|network|fetch error|connection was lost|timed? ?out/i.test(message);

/** null = fine; 'phone' = no connection; 'server' = connected, but nothing gets through. */
export function useConnection(): null | 'phone' | 'server' {
  const online = useOnline();
  const { sync } = useDb();
  if (!online) return 'phone';
  return sync.userId && sync.status === 'offline' ? 'server' : null;
}
