import { useEffect, useState } from 'react';
import './SearchBar.css';

/** Debounced so typing does not fire a request per keystroke. */
export function SearchBar({ value, onChange, placeholder = 'Search', delay = 300, label }) {
  const [local, setLocal] = useState(value || '');

  useEffect(() => setLocal(value || ''), [value]);
  useEffect(() => {
    if (local === (value || '')) return;
    const id = setTimeout(() => onChange(local), delay);
    return () => clearTimeout(id);
  }, [local]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="oc-search">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
        <path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={local}
        aria-label={label || placeholder}
        placeholder={placeholder}
        onChange={(e) => setLocal(e.target.value)}
      />
      {local && (
        <button type="button" onClick={() => { setLocal(''); onChange(''); }} aria-label="Clear search">
          Clear
        </button>
      )}
    </div>
  );
}
