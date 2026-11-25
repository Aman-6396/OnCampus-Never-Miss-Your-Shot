import api from './api.js';

/** The server decides eligibility. The client only asks for a window of time. */
export const fetchEvents = (params) => api.get('/calendar/events', { params });
export const fetchEvent = (id) => api.get(`/calendar/events/${id}`);
