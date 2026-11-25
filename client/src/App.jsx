import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';
import { PortalLayout } from './components/PortalLayout.jsx';
import { StateBlock } from './components/StateBlock.jsx';

const LoginPage = lazy(() => import('./pages/Login/Login.jsx'));
const CalendarPage = lazy(() => import('./pages/Calendar/Calendar.jsx'));
const NotificationsPage = lazy(() => import('./pages/Notifications/Notifications.jsx'));
const CompaniesPage = lazy(() => import('./pages/Companies/Companies.jsx'));
const CompanyDetailsPage = lazy(() => import('./pages/CompanyDetails/CompanyDetails.jsx'));
const CompanyQuestionsPage = lazy(() => import('./pages/CompanyQuestions/CompanyQuestions.jsx'));
const ProfilePage = lazy(() => import('./pages/Profile/Profile.jsx'));
const PlacementDrivesPage = lazy(() => import('./pages/PlacementDrives/PlacementDrives.jsx'));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <NotificationProvider>
          <Suspense fallback={<div className="oc-page"><StateBlock kind="loading" rows={3} /></div>}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />

              <Route path="/portal" element={<PortalLayout />}>
                <Route index element={<Navigate to="/portal/calendar" replace />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="placement-drives" element={<PlacementDrivesPage />} />
                <Route path="companies" element={<CompaniesPage />} />
                <Route path="companies/:companyId" element={<CompanyDetailsPage />} />
                <Route path="companies/:companyId/questions" element={<CompanyQuestionsPage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>

              <Route path="/" element={<Navigate to="/portal/calendar" replace />} />
              <Route
                path="*"
                element={
                  <div className="oc-page">
                    <StateBlock
                      kind="empty"
                      title="That page does not exist"
                      message="The link may be from another module that has not shipped yet."
                    />
                  </div>
                }
              />
            </Routes>
          </Suspense>
        </NotificationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
