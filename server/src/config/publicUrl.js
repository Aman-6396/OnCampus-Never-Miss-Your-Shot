/** Public web app URL for email links and Google OAuth redirects. */
export function publicAppUrl() {
  return (process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/$/, '');
}
