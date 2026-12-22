import { useEffect, useState } from 'react';
import {
  DEVICE_BOOKS_PROXY_STORAGE_KEY,
  getDeviceBooksProxyUrl,
} from '../features/catalog/providers/google-books-provider.js';

export type GoogleBooksConfigStatus = 'unknown' | 'configured' | 'unconfigured';

export const BOOKS_PROXY_CHANGE_EVENT = 'bunko:books-proxy-change';

let cachedServerStatus: 'unknown' | 'configured' | 'unconfigured' = 'unknown';
let inFlightCheck: Promise<'configured' | 'unconfigured'> | null = null;

async function fetchServerBooksStatus(): Promise<'configured' | 'unconfigured'> {
  if (cachedServerStatus !== 'unknown') return cachedServerStatus;
  if (inFlightCheck) return inFlightCheck;

  inFlightCheck = (async () => {
    try {
      const res = await fetch('/api/books/status', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        cachedServerStatus = 'unconfigured';
        return cachedServerStatus;
      }
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        cachedServerStatus = 'unconfigured';
        return cachedServerStatus;
      }
      const data = await res.json();
      cachedServerStatus = data?.keyConfigured === true ? 'configured' : 'unconfigured';
      return cachedServerStatus;
    } catch {
      cachedServerStatus = 'unconfigured';
      return cachedServerStatus;
    } finally {
      inFlightCheck = null;
    }
  })();

  return inFlightCheck;
}

/**
 * Checks whether Google Books has a dedicated configuration active on this device
 * (local/Cloudflare personal proxy URL) or on the server proxy (`/api/books/status`).
 * Gracefully resolves to `'unconfigured'` when running without a connected backend.
 */
export function useGoogleBooksConfigStatus(enabled: boolean): GoogleBooksConfigStatus {
  const [proxyConfigured, setProxyConfigured] = useState<boolean>(() =>
    Boolean(getDeviceBooksProxyUrl())
  );
  const [serverStatus, setServerStatus] = useState<'unknown' | 'configured' | 'unconfigured'>(
    () => cachedServerStatus
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncProxy = () => {
      setProxyConfigured(Boolean(getDeviceBooksProxyUrl()));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === DEVICE_BOOKS_PROXY_STORAGE_KEY) {
        syncProxy();
      }
    };
    window.addEventListener(BOOKS_PROXY_CHANGE_EVENT, syncProxy);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(BOOKS_PROXY_CHANGE_EVENT, syncProxy);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!enabled || proxyConfigured) return;
    if (cachedServerStatus !== 'unknown') {
      setServerStatus(cachedServerStatus);
      return;
    }
    let cancelled = false;
    void fetchServerBooksStatus().then((resolved) => {
      if (!cancelled) setServerStatus(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, proxyConfigured]);

  if (!enabled) return 'unconfigured';
  if (proxyConfigured) return 'configured';
  return serverStatus;
}
