import './StateBlock.css';

/**
 * Every data view uses this for loading / empty / error so the three states
 * are never styled inconsistently or, worse, forgotten.
 */
export function StateBlock({ kind, title, message, action, rows = 3 }) {
  if (kind === 'loading') {
    return (
      <div className="oc-state" aria-busy="true" aria-live="polite">
        <span className="oc-visually-hidden">Loading</span>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="oc-skeleton oc-state__row" />
        ))}
      </div>
    );
  }
  return (
    <div className={`oc-state oc-state--${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      <h3 className="oc-state__title">{title}</h3>
      {message && <p className="oc-state__message">{message}</p>}
      {action}
    </div>
  );
}
