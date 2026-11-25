import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar.jsx';
import { Navbar } from './Navbar.jsx';
import { StateBlock } from './StateBlock.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import './PortalLayout.css';

const TITLES = [
  [/^\/portal\/calendar/, 'Smart placement calendar'],
  [/^\/portal\/notifications/, 'Notifications'],
  [/^\/portal\/placement-drives/, 'Placement drives'],
  [/^\/portal\/profile/, 'Your profile'],
  [/\/questions$/, 'Question bank'],
  [/^\/portal\/companies\/.+/, 'Company details'],
  [/^\/portal\/companies/, 'Company knowledge']
];

export function PortalLayout() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [pathname]);

  if (loading) {
    return <div className="oc-page"><StateBlock kind="loading" rows={3} /></div>;
  }
  if (!user) return <Navigate to="/login" replace />;

  const title = TITLES.find(([re]) => re.test(pathname))?.[1] || 'Portal';

  return (
    <div className="oc-shell">
      <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      {menuOpen && <div className="oc-shell__scrim" onClick={() => setMenuOpen(false)} />}
      <div className="oc-shell__main">
        <Navbar title={title} onMenu={() => setMenuOpen(true)} />
        <Outlet />
      </div>
    </div>
  );
}
