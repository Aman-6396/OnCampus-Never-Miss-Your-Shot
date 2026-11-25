import api from './api.js';

export const fetchMyProfile = () => api.get('/profile/me');
export const updateMyProfile = (payload) => api.put('/profile/me', payload);

export const uploadResume = (file) => {
  const form = new FormData();
  form.append('resume', file);
  // Let the browser set the multipart boundary.
  return api.post('/profile/me/resume', form, { headers: { 'Content-Type': undefined } });
};

export const parseResume = (file) => {
  const form = new FormData();
  if (file) form.append('resume', file);
  return api.post('/profile/me/resume/parse', form, { headers: { 'Content-Type': undefined } });
};

/**
 * The resume endpoint is authenticated with a Bearer header, which a plain
 * <a href> cannot send — so fetch it as a blob and hand it to the browser.
 */
export async function downloadMyResume(fileName = 'resume.pdf') {
  const token = localStorage.getItem('oncampus.token');
  const res = await fetch(`${import.meta.env.VITE_API_BASE_URL || '/api'}/profile/me/resume`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error('Your resume could not be downloaded. Please try again.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function openMyResume() {
  const token = localStorage.getItem('oncampus.token');
  const res = await fetch(`${import.meta.env.VITE_API_BASE_URL || '/api'}/profile/me/resume`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error('Your resume could not be opened. Please try again.');
  const blob = await res.blob();
  window.open(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })), '_blank', 'noopener');
}
