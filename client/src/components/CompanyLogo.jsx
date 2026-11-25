import { useState } from 'react';
import { initials } from '../utils/format.js';
import './CompanyLogo.css';

/** Falls back to a monogram rather than a broken image icon. */
export function CompanyLogo({ src, name, size = 44 }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.36 };

  if (!src || failed) {
    return <span className="oc-logo oc-logo--mono" style={style} aria-hidden="true">{initials(name)}</span>;
  }
  return (
    <span className="oc-logo" style={style}>
      <img src={src} alt="" onError={() => setFailed(true)} />
    </span>
  );
}
