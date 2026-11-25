import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PlacementDriveCard } from '../../components/PlacementDriveCard.jsx';
import { LoadingState } from '../../components/LoadingState.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { EmptyState } from '../../components/EmptyState.jsx';
import { fetchDrives } from '../../services/placementDriveApi.js';
import { getDrivePhase } from '../../utils/drivePhase.js';
import './PlacementDrives.css';

export default function PlacementDrivesPage() {
  const [params, setParams] = useSearchParams();
  const [drives, setDrives] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('open');
  const [autoApplyDrive, setAutoApplyDrive] = useState('');
  const [focusDrive, setFocusDrive] = useState('');

  const load = useCallback(() => {
    setStatus('loading');
    fetchDrives()
      .then((d) => { setDrives(d); setStatus('ready'); })
      .catch((e) => { setError(e.message); setStatus('error'); });
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    const target = params.get('drive');
    if (status !== 'ready' || !target || !drives.some((drive) => drive.id === target)) return;
    setFocusDrive(target);
    document.getElementById(`drive-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const next = new URLSearchParams(params);
    next.delete('drive');
    setParams(next, { replace: true });
  }, [status, drives, params, setParams]);

  useEffect(() => {
    if (!focusDrive) return;
    const timer = window.setTimeout(() => setFocusDrive(''), 4500);
    return () => window.clearTimeout(timer);
  }, [focusDrive]);

  useEffect(() => {
    const target = params.get('applyDrive');
    if (status !== 'ready' || !target || !drives.some((drive) => drive.id === target)) return;
    setAutoApplyDrive(target);
    const next = new URLSearchParams(params);
    next.delete('applyDrive');
    setParams(next, { replace: true });
  }, [status, drives, params, setParams]);

  const shown = useMemo(
    () => drives.filter((d) => (filter === 'all' ? true : filter === 'open' ? getDrivePhase(d) !== 'closed' : getDrivePhase(d) === 'closed')),
    [drives, filter]
  );

  return (
    <div className="oc-page">
      <div className="oc-page__head">
        <h1>Placement drives</h1>
      </div>

      <div className="oc-drives__filters" role="group" aria-label="Filter drives">
        {[['open', 'Open'], ['closed', 'Closed'], ['all', 'All']].map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key}
            className={`oc-chip${filter === key ? ' oc-chip--on' : ''}`} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="oc-drives__legend" aria-label="Drive status colors">
        <span><i className="oc-drives__dot oc-drives__dot--upcoming" />Upcoming</span>
        <span><i className="oc-drives__dot oc-drives__dot--ongoing" />Ongoing · deadline within 7 days</span>
        <span><i className="oc-drives__dot oc-drives__dot--closed" />Closed · deadline passed</span>
      </div>

      {status === 'loading' && <LoadingState rows={3} />}
      {status === 'error' && <ErrorState title="Placement drives could not load" message={error} onRetry={load} />}
      {status === 'ready' && shown.length === 0 && (
        <EmptyState
          title={filter === 'open' ? 'No open drives right now' : 'No drives to show'}
          message="New drives appear here as soon as the placement cell publishes them."
        />
      )}

      <div className="oc-drives__grid">
        {shown.map((d) => <PlacementDriveCard id={`drive-${d.id}`} key={d.id} drive={d} autoOpenApply={autoApplyDrive === d.id} highlighted={focusDrive === d.id} />)}
      </div>
    </div>
  );
}
