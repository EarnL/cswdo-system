import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api from '../api';

const emptyData = { unread_count: 0, notifications: [] };
const FOCUS_REFETCH_COOLDOWN_MS = 15000;
const NotificationContext = createContext({
  data: emptyData, loading: false, setData: () => {}, refreshNotifications: () => {},
});

// One request stream keeps the sidebar badge and header bell in sync.
export function NotificationProvider({ children, enabled = true }) {
  const [data, setData] = useState(emptyData);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const lastFetchedAtRef = useRef(0);

  useEffect(() => {
    if (!enabled) { setData(emptyData); setLoading(false); return; }
    let mounted = true;
    let pending = false;
    async function fetchNotifications(force = false) {
      if (pending) return;
      const now = Date.now();
      if (!force && now - lastFetchedAtRef.current < FOCUS_REFETCH_COOLDOWN_MS) return;
      pending = true;
      try {
        const response = await api.get('/notifications/', { silent: true });
        lastFetchedAtRef.current = Date.now();
        if (mounted) setData({ ...emptyData, ...response.data });
      } catch (error) {
        // Preserve the last known count during a temporary connection failure.
        console.error('Failed to load notifications', error);
      } finally {
        pending = false;
        if (mounted) setLoading(false);
      }
    }
    fetchNotifications(true);
    const interval = setInterval(() => fetchNotifications(true), 60000);
    const onFocus = () => fetchNotifications(false);
    window.addEventListener('focus', onFocus);
    return () => {
      mounted = false;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, revision]);

  const refreshNotifications = useCallback(() => setRevision((value) => value + 1), []);
  const contextValue = useMemo(
    () => ({ data, setData, loading, refreshNotifications }),
    [data, loading, refreshNotifications]
  );

  return <NotificationContext.Provider value={contextValue}>
    {children}
  </NotificationContext.Provider>;
}

export const useNotifications = () => useContext(NotificationContext);
