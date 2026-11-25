import api from './api.js';

export const fetchDrives = (params) => api.get('/placement-drives', { params });
export const fetchDrive = (id) => api.get(`/placement-drives/${id}`);
export const applyToDrive = (id) => api.post(`/placement-drives/${id}/apply`);
export const downloadDriveResource = (id) => api.get(`/placement-drives/${id}/resource`, { responseType: 'blob' });
