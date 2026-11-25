import { NotificationBell } from './NotificationBell.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import './Navbar.css';

export function Navbar({ onMenu, title }) {
  const { user } = useAuth();
  const firstName = user?.name?.split(' ')[0];

  return (
    <header className="oc-topbar">
      <button type="button" className="oc-topbar__menu" onClick={onMenu} aria-label="Open navigation">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>

      <p className="oc-topbar__crumb">{title}</p>

      <div className="oc-topbar__right">
        <NotificationBell />
        <span className="oc-topbar__greeting">{firstName}</span>
      </div>
    </header>
  );
}
