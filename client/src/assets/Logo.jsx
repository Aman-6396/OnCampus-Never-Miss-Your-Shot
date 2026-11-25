/**
 * Renders the supplied OnCampus logo asset (client/public/brand/).
 * `variant="full"` is the icon + "OnCampus" wordmark together (oncampus-logo.png);
 * `variant="icon"` is the briefcase mark alone (oncampus-icon.png), for tight
 * spaces like a collapsed sidebar or a favicon-sized slot.
 *
 * The source PNG has a dark maroon outline and wordmark, so on the navy
 * sidebar/login panel it is set on a light backing chip for contrast rather
 * than being recolored — the brief asks us not to redesign the logo itself.
 */
export function Logo({ height = 40, variant = 'full', onDark = false, className = '' }) {
  const src = variant === 'icon' ? '/brand/oncampus-icon.png' : '/brand/oncampus-logo.png';
  const alt = 'OnCampus: Never miss your shot';

  const img = <img src={src} alt={alt} height={height} style={{ display: 'block', width: 'auto' }} />;

  if (!onDark) return <span className={className}>{img}</span>;

  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        background: 'var(--oat-silk)',
        borderRadius: 'var(--radius-md)',
        padding: variant === 'icon' ? '6px' : '8px 14px'
      }}
    >
      {img}
    </span>
  );
}
