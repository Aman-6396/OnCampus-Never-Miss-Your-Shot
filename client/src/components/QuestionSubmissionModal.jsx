import { useRef, useState, useEffect } from 'react';
import { submitQuestion } from '../services/companyApi.js';
import './QuestionSubmissionModal.css';

const YEAR_NOW = new Date().getFullYear();

/**
 * "Share Your Question". submittedBy/submittedAt/verificationStatus/verified
 * are never sent from here — the backend derives all of them from the
 * authenticated JWT, and would ignore these fields even if we sent them.
 */
export function QuestionSubmissionModal({ companyId, companyName, options, onClose, onSubmitted }) {
  const dialogRef = useRef(null);
  const [form, setForm] = useState({
    year: String(YEAR_NOW), round: options.rounds[0] || '', category: options.categories[0] || 'Other',
    question: '', difficulty: '', topics: ''
  });
  const [status, setStatus] = useState('idle'); // idle | saving | done | error
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setStatus('saving'); setError('');
    try {
      const res = await submitQuestion(companyId, {
        year: Number(form.year),
        round: form.round,
        category: form.category,
        question: form.question.trim(),
        difficulty: form.difficulty || undefined,
        topics: form.topics.split(',').map((t) => t.trim()).filter(Boolean)
      });
      setStatus('done');
      onSubmitted?.(res);
    } catch (err) {
      setStatus('error');
      setError(err.message || 'Your question could not be submitted. Please try again.');
    }
  };

  return (
    <div className="oc-modal__backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="oc-modal oc-qsubmit" role="dialog" aria-modal="true" aria-label="Share your question" tabIndex={-1} ref={dialogRef}>
        <button type="button" className="oc-modal__close" onClick={onClose} aria-label="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>

        {status === 'done' ? (
          <div className="oc-modal__body oc-qsubmit__done">
            <h2>Thanks for sharing</h2>
            <p>
              Your question is in for review. Once a moderator approves it, it'll appear in the
              {' '}{companyName} question bank for future students.
            </p>
            <button type="button" className="oc-btn oc-btn--primary" onClick={onClose}>Done</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <header className="oc-modal__head">
              <div>
                <p className="oc-modal__company">{companyName}</p>
                <h2>Share your question</h2>
                <p className="oc-qsubmit__hint">
                  Questions recalled and submitted by students after participating in previous
                  placement rounds. Not official PYQs.
                </p>
              </div>
            </header>

            <div className="oc-modal__body oc-qsubmit__grid">
              <label>
                Year
                <input type="number" min="2000" max={YEAR_NOW + 1} required value={form.year} onChange={set('year')} />
              </label>
              <label>
                Round
                <select value={form.round} onChange={set('round')}>
                  {options.rounds.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label>
                Category
                <select value={form.category} onChange={set('category')}>
                  {options.categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label>
                <span>Difficulty <span className="oc-qsubmit__optional">optional</span></span>
                <select value={form.difficulty} onChange={set('difficulty')}>
                  <option value="">Not sure</option>
                  {options.difficulties.filter((d) => d !== 'Unknown').map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label className="oc-qsubmit__full">
                Question
                <textarea
                  required minLength={10} maxLength={2000} rows={4}
                  placeholder="Write the question as closely as you remember it…"
                  value={form.question} onChange={set('question')}
                />
              </label>
              <label className="oc-qsubmit__full">
                <span>Topics <span className="oc-qsubmit__optional">optional, comma-separated</span></span>
                <input type="text" placeholder="arrays, two pointers" value={form.topics} onChange={set('topics')} />
              </label>
            </div>

            {error && <p className="oc-qsubmit__error">{error}</p>}

            <footer className="oc-modal__foot">
              <button type="submit" className="oc-btn oc-btn--primary" disabled={status === 'saving'}>
                {status === 'saving' ? 'Submitting' : 'Submit for review'}
              </button>
              <button type="button" className="oc-btn oc-btn--ghost" onClick={onClose}>Cancel</button>
            </footer>
          </form>
        )}
      </div>
    </div>
  );
}
