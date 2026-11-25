import { NavLink } from 'react-router-dom';
import { useNotifications } from '../context/NotificationContext.jsx';
import './NotificationBell.css';

export function NotificationBell() {
  const { unreadCount } = useNotifications();
  const label = unreadCount
    ? `Notifications, ${unreadCount} unread`
    : 'Notifications';

  return (
    <NavLink to="/portal/notifications" className="oc-bell" aria-label={label}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M18 8a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/>
        <path d="M13.7 20a2 2 0 0 1-3.4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      </svg>
      {unreadCount > 0 && <span className="oc-bell__count">{unreadCount > 9 ? '9+' : unreadCount}</span>}
    </NavLink>
  );
}
