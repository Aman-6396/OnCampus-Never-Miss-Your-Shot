import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CompanyLogo } from './CompanyLogo.jsx';
import { formatDate, formatDateLong, relativeTime } from '../utils/format.js';
import { applyToDrive, downloadDriveResource } from '../services/placementDriveApi.js';
import { getDrivePhase } from '../utils/drivePhase.js';
import { fetchMyProfile } from '../services/profileApi.js';
import './PlacementDriveCard.css';

export function PlacementDriveCard({ id, drive, autoOpenApply = false, highlighted = false }) {
  const [applied, setApplied] = useState(false);
  const [applying, setApplying] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [formOpened, setFormOpened] = useState(false);
  const [choiceOpen, setChoiceOpen] = useState(autoOpenApply);
  const [detailsOpen, setDetailsOpen] = useState(highlighted);
  const [resume, setResume] = useState(null);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [resumeError, setResumeError] = useState('');
  const phase = getDrivePhase(drive);
  const closed = phase === 'closed';
  const phaseLabel = { closed: 'Closed', ongoing: 'Ongoing', upcoming: 'Upcoming' }[phase];
  const available = (value) => value !== null && value !== undefined && String(value).trim() !== '' && value !== 'Information not available.';
  const showDescription = available(drive.description) && !/^sample drive for development\b/i.test(String(drive.description).trim());
  const formUrl = (() => {
    try {
      const url = new URL(drive.applyUrl || '');
      if (!['http:', 'https:'].includes(url.protocol) || /(^|\.)example\.(com|org|net)$/i.test(url.hostname)) return '';
      return url.href;
    } catch { return ''; }
  })();

  useEffect(() => { if (highlighted) setDetailsOpen(true); }, [highlighted]);
  useEffect(() => { if (autoOpenApply) openApplyChoice(); }, [autoOpenApply]);

  async function openApplyChoice() {
    setChoiceOpen(true);
    setFormSubmitted(false);
    setFormOpened(false);
    setResumeError('');
    setResumeLoading(true);
    try { setResume((await fetchMyProfile()).resume || null); }
    catch (error) { setResumeError(error.message || 'Could not load your profile resume.'); }
    finally { setResumeLoading(false); }
  }

  const updateResume = () => {
    sessionStorage.setItem('oncampus.pendingApplyDrive', drive.id);
    setChoiceOpen(false);
    setDetailsOpen(false);
    window.location.assign('/portal/profile?focus=resume');
  };

  const applyWithCurrentResume = async () => {
    if (applying || applied || !resume || (formUrl && !formSubmitted)) return;
    setApplying(true);
    try {
      await applyToDrive(drive.id);
      setApplied(true);
      setChoiceOpen(false);
      setDetailsOpen(false);
    } catch (error) {
      window.alert(error.message || 'Could not record your application.');
    } finally { setApplying(false); }
  };

  const downloadResource = async () => {
    try {
      const pdf = await downloadDriveResource(drive.id);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = drive.resourcePdf?.fileName || `${drive.company?.name || 'placement'}-resource.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) { window.alert(error.message || 'Could not download this resource.'); }
  };

  const fieldRows = [
    ['Job role', drive.jobRole], ['Designation', drive.designation], ['Employment type', drive.employmentType],
    ['Compensation type', drive.payType], ['Package', drive.salary], ['Stipend', drive.stipend],
    ['Openings', drive.openings], ['Duration', drive.duration], ['Pre-placement offer', drive.ppo],
    ['Eligible branches', drive.eligibleBranches], ['Eligible batch', drive.eligibleBatch],
    ['Drive venue', drive.driveVenue], ['Drive time', drive.driveTime],
    ['Assessment mode', drive.assessmentMode], ['Assessment details', drive.assessmentDetails],
    ['Number of rounds', drive.totalRounds], ['Bond', drive.bondDetails],
    ['Application form', formUrl || 'Apply through OnCampus']
  ].filter(([, value]) => available(value));

  return (
    <>
      <article id={id} className={`oc-drive oc-drive--${phase}${highlighted ? ' oc-drive--highlighted' : ''}`}>
        <button type="button" className="oc-drive__open" onClick={() => setDetailsOpen(true)} aria-label={`View ${drive.company?.name || 'placement'} drive details`}>
          <header className="oc-drive__head">
            <CompanyLogo src={drive.company?.logo} name={drive.company?.name || ''} size={44} />
            <div className="oc-drive__identity">
              <h3>{drive.company?.name}</h3>
              {(drive.jobRole || drive.designation) && <p>{drive.jobRole || drive.designation}</p>}
              <span className={`oc-drive__phase oc-drive__phase--${phase}`}>{phaseLabel}</span>
            </div>
          </header>
          <dl className="oc-drive__facts">
            <div><dt>Apply by</dt><dd>{formatDate(drive.lastDateToApply)}</dd></div>
            {drive.examDate && <div><dt>Exam</dt><dd>{formatDate(drive.examDate)}</dd></div>}
            {available(drive.location) && <div><dt>Location</dt><dd>{drive.location}</dd></div>}
            {available(drive.salary) && <div><dt>Package</dt><dd>{drive.salary}</dd></div>}
          </dl>
          <span className="oc-drive__view">View drive details</span>
        </button>
        <footer className="oc-drive__foot">
          {closed
            ? <button type="button" className="oc-btn oc-btn--ghost" disabled>Applications closed</button>
            : <button type="button" className="oc-btn oc-btn--primary" onClick={openApplyChoice} disabled={applied || applying}>{applied ? 'Applied' : 'Apply'}</button>}
          {drive.company?.slug && <Link className="oc-btn oc-btn--ghost" to={`/portal/companies/${drive.company.slug}`}>Company information</Link>}
        </footer>
      </article>

      {detailsOpen && <div className="oc-drive-modal" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsOpen(false); }}>
        <section className="oc-drive-modal__card" role="dialog" aria-modal="true" aria-labelledby={`drive-title-${drive.id}`}>
          <button type="button" className="oc-drive-modal__close" aria-label="Close drive details" onClick={() => setDetailsOpen(false)}>×</button>
          <header className="oc-drive-modal__head">
            <CompanyLogo src={drive.company?.logo} name={drive.company?.name || ''} size={52} />
            <div><h2 id={`drive-title-${drive.id}`}>{drive.company?.name}</h2><span className={`oc-drive__phase oc-drive__phase--${phase}`}>{phaseLabel}</span></div>
          </header>
          <div className="oc-drive-modal__dates">
            <p><strong>Last date to apply</strong><span>{formatDateLong(drive.lastDateToApply)} {!closed && `· ${relativeTime(drive.lastDateToApply)}`}</span></p>
            {drive.examDate && <p><strong>Exam date</strong><span>{formatDate(drive.examDate)}</span></p>}
          </div>
          {fieldRows.length > 0 && <dl className="oc-drive__all-details">
            {fieldRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{String(value)}</dd></div>)}
          </dl>}
          {showDescription && <section className="oc-drive-modal__description"><h3>Job description</h3><p>{drive.description}</p></section>}
          {drive.resourcePdf && <button type="button" className="oc-btn oc-btn--ghost" onClick={downloadResource}>Download student resource</button>}
          <footer className="oc-drive__foot">
            {closed
              ? <button type="button" className="oc-btn oc-btn--ghost" disabled>Applications closed</button>
              : <button type="button" className="oc-btn oc-btn--primary" onClick={openApplyChoice} disabled={applied || applying}>{applied ? 'Applied' : 'Apply'}</button>}
            {drive.company?.slug && <Link className="oc-btn oc-btn--ghost" to={`/portal/companies/${drive.company.slug}`}>Company information</Link>}
          </footer>
        </section>
      </div>}

      {choiceOpen && <div className="oc-apply-modal" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setChoiceOpen(false); }}>
        <section className="oc-apply-modal__card" role="dialog" aria-modal="true" aria-labelledby={`apply-title-${drive.id}`}>
          <button type="button" className="oc-apply-modal__close" aria-label="Close" onClick={() => setChoiceOpen(false)}>×</button>
          <h2 id={`apply-title-${drive.id}`}>Choose a resume for {drive.company?.name}</h2>
          {resumeLoading ? <p>Checking your profile…</p> : resume ? <p className="oc-apply-modal__resume">Current resume: <strong>{resume.fileName}</strong></p> : <p className="oc-apply-modal__error">No resume is saved in your profile yet.</p>}
          {resumeError && <p className="oc-apply-modal__error" role="alert">{resumeError}</p>}
          {formUrl && <div className="oc-apply-modal__external-form">
            <p>Complete the employer’s application form before applying here.</p>
            <a className="oc-btn oc-btn--secondary" href={formUrl} target="_blank" rel="noopener noreferrer" onClick={() => { setFormOpened(true); setFormSubmitted(false); }}>Open application form</a>
            <label><input type="checkbox" disabled={!formOpened} checked={formSubmitted} onChange={(event) => setFormSubmitted(event.target.checked)} /> I submitted the form</label>
          </div>}
          <div className="oc-apply-modal__actions">
            <button type="button" className="oc-btn oc-btn--primary" disabled={!resume || applying || resumeLoading || (formUrl && !formSubmitted)} onClick={applyWithCurrentResume}>{applying ? 'Applying…' : formUrl ? 'Confirm and apply with current resume' : 'Apply with current resume'}</button>
            <button type="button" className="oc-btn oc-btn--ghost" onClick={updateResume}>Update resume first</button>
          </div>
        </section>
      </div>}
    </>
  );
}
