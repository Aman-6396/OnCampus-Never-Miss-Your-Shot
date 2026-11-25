import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { fetchUnreadCount } from '../services/notificationApi.js';
import { useAuth } from './AuthContext.jsx';

const NotificationContext = createContext({ unreadCount: 0, refresh: () => {} });
// A short polling window keeps in-app alerts fresh across devices during a live demo.
const POLL_MS = 5_000;

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(() => {
    if (!user) return;
    fetchUnreadCount()
      .then((d) => setUnreadCount(d.unreadCount))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    refresh();
    if (!user) return;
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [user, refresh]);

  return (
    <NotificationContext.Provider value={{ unreadCount, refresh, setUnreadCount }}>
      {children}
    </NotificationContext.Provider>
  );
}

export const useNotifications = () => useContext(NotificationContext);
