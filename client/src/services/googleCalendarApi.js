import api from './api.js';

export const fetchGoogleStatus = () => api.get('/google/status');
export const fetchAuthUrl = () => api.get('/google/auth-url');
export const addEventToGoogle = (eventId) => api.post(`/google/events/${eventId}`);
export const syncAllToGoogle = () => api.post('/google/sync');
export const disconnectGoogle = () => api.delete('/google/disconnect');

/** Full-page redirect: Google will not render inside an iframe. */
export const startGoogleConnect = async () => {
  const { url } = await fetchAuthUrl();
  window.location.assign(url);
};
