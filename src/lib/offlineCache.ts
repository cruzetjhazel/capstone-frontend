import axios from "axios";

/**
 * Keeps the last successful server answer on this device, so the booking page
 * can still be drawn after a refresh with no internet.
 */
const PREFIX = "snapbulan:offline:v1:";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function readCache<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as { savedAt: number; data: T };
    if (Date.now() - entry.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(PREFIX + key);
      return undefined;
    }
    return entry.data;
  } catch {
    return undefined;
  }
}

export function writeCache(key: string, data: unknown): void {
  const value = JSON.stringify({ savedAt: Date.now(), data });
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Storage is full: drop the cached server data (never the booking drafts) and retry once.
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(PREFIX))
        .forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(PREFIX + key, value);
    } catch {
      // Storage is unavailable. The page still works online.
    }
  }
}

export function removeCache(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // ignore
  }
}

/** True when the server could not be reached at all (not a real "no" from the API). */
function isUnreachable(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === undefined || status === 502 || status === 503 || status === 504;
}

/** Ask the server first; use the saved copy only when the server can't be reached. */
export async function offlineFirst<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  try {
    const data = await fetcher();
    writeCache(key, data);
    return data;
  } catch (error) {
    if (isUnreachable(error)) {
      const saved = readCache<T>(key);
      if (saved !== undefined) return saved;
    }
    throw error;
  }
}