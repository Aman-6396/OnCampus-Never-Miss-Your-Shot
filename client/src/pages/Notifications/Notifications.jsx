import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StateBlock } from '../../components/StateBlock.jsx';
import { CompanyLogo } from '../../components/CompanyLogo.jsx';
import {
  fetchNotifications, markRead, markAllRead
} from '../../services/notificationApi.js';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { NOTIFICATION_LABEL, formatDate, relativeTime } from '../../utils/format.js';
import './Notifications.css';

const CRITICAL = ['APPLICATION_DEADLINE', 'FINAL_SELECTION', 'INTERVIEW_SHORTLISTED'];

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'INTERVIEW_SHORTLISTED,FINAL_SELECTION,RESULT', label: 'Results and selections' },
  { key: 'APPLICATION_DEADLINE,ASSESSMENT_REMINDER,EXAM_REMINDER,INTERVIEW_REMINDER', label: 'Reminders' }
];

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { refresh } = useNotifications();
  const [filter, setFilter] = useState('all');
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const load = useCallback(({ silent = false } = {}) => {
    if (!silent) setStatus('loading');
    const params = { limit: 50 };
    if (filter === 'unread') params.unreadOnly = 'true';
    else if (filter !== 'all') params.type = filter;

    // The axios interceptor already unwraps to response.data, so `data` is the
    // array and `meta` rides alongside it on the same envelope.
    return fetchNotifications(params)
      .then((data) => {
        setItems(Array.isArray(data) ? data : data.data || []);
        setStatus('ready');
      })
      .catch((e) => {
        setError(e.message);
        setStatus('error');
      });
  }, [filter]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => load({ silent: true }), 5_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const open = async (n) => {
    if (!n.isRead) {
      await markRead(n.id).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      refresh();
    }
    if (n.eventId) navigate(`/portal/calendar?event=${n.eventId}`);
    else if (n.isDriveAnnouncement && n.driveId) navigate(`/portal/placement-drives?drive=${n.driveId}`);
  };

  const readAll = async () => {
    await markAllRead().catch(() => {});
    setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
    refresh();
  };

  const unread = items.filter((i) => !i.isRead).length;

  return (
    <div className="oc-page">
      <div className="oc-page__head oc-notif__head">
        <div>
          <h1>Notifications</h1>
        </div>
        {unread > 0 && (
          <button type="button" className="oc-btn oc-btn--ghost" onClick={readAll}>
            Mark all as read
          </button>
        )}
      </div>

      <div className="oc-notif__filters">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            className={`oc-chip${filter === f.key ? ' oc-chip--on' : ''}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
            {f.key === 'unread' && unread > 0 && <span className="oc-notif__count">{unread}</span>}
          </button>
        ))}
      </div>

      {status === 'loading' && <StateBlock kind="loading" rows={5} />}
      {status === 'error' && (
        <StateBlock
          kind="error"
          title="Notifications could not load"
          message={error}
          action={<button type="button" className="oc-btn oc-btn--secondary" onClick={load}>Try again</button>}
        />
      )}
      {status === 'ready' && items.length === 0 && (
        <StateBlock
          kind="empty"
          title="Nothing here yet"
          message={
            filter === 'unread'
              ? 'You have read everything. New reminders will appear as your rounds get closer.'
              : 'New drive announcements, admin updates and reminders will appear here.'
          }
        />
      )}

      <ul className="oc-notif__list">
        {items.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              className={`oc-notif${n.isRead ? '' : ' oc-notif--unread'}`}
              onClick={() => open(n)}
            >
              <CompanyLogo src={n.company?.logo} name={n.company?.name || 'OnCampus'} size={40} />
              <span className="oc-notif__body">
                <span className="oc-notif__top">
                  <span className={`oc-tag ${CRITICAL.includes(n.type) ? 'oc-tag--critical' : 'oc-tag--info'}`}>
                    {NOTIFICATION_LABEL[n.type]}
                  </span>
                  {n.isAdminNotification && <span className="oc-tag oc-tag--admin">Admin</span>}
                  <span className="oc-notif__time" title={formatDate(n.sentAt)}>
                    {relativeTime(n.sentAt)}
                  </span>
                </span>
                <span className="oc-notif__title">{n.title}</span>
                <span className="oc-notif__message">{n.message}</span>
              </span>
              {!n.isRead && <span className="oc-notif__dot" aria-label="Unread" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
