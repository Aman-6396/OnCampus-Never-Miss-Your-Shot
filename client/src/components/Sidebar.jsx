import { NavLink, Link } from 'react-router-dom';
import { Logo } from '../assets/Logo.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import './Sidebar.css';

const LINKS = [
  { to: '/portal/calendar', label: 'Calendar', icon: 'M7 3v3M17 3v3M3.5 9h17M5 6h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 6Z' },
  { to: '/portal/notifications', label: 'Notifications', icon: 'M18 8a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6Z' },
  { to: '/portal/placement-drives', label: 'Placement Drives', icon: 'M4 8h16v11H4zM9 8V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V8M4 13h16' },
  { to: '/portal/companies', label: 'Companies & Questions', icon: 'M4 20V6.5L12 4v16M12 20h8V10l-8-2.5M7.5 9v1M7.5 13v1M15.5 13v1M15.5 16.5v1' },
  { to: '/portal/profile', label: 'Profile', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0' }
];

export function Sidebar({ open, onNavigate }) {
  const { unreadCount } = useNotifications();
  const { user, signOut } = useAuth();

  return (
    <aside className={`oc-sidebar${open ? ' oc-sidebar--open' : ''}`}>
      <div className="oc-sidebar__brand">
        <Link to="/portal/calendar" onClick={onNavigate} aria-label="OnCampus — go to your placement calendar">
          <Logo height={36} onDark />
        </Link>
      </div>

      <nav className="oc-sidebar__nav" aria-label="Main">
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} className="oc-navlink" onClick={onNavigate}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true">
              <path d={l.icon} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{l.label}</span>
            {l.label === 'Notifications' && unreadCount > 0 && (
              <span className="oc-navlink__badge">{unreadCount}</span>
            )}
          </NavLink>
        ))}
      </nav>


      <div className="oc-sidebar__foot">
        <p className="oc-sidebar__user">{user?.name}</p>
        <p className="oc-sidebar__meta">{user?.rollNumber || user?.email}</p>
        <button type="button" className="oc-sidebar__signout" onClick={signOut}>Sign out</button>
      </div>
    </aside>
  );
}
