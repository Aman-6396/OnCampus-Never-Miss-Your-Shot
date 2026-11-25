import api from './api.js';

export const fetchNotifications = (params) => api.get('/notifications', { params });
export const fetchUnreadCount = () => api.get('/notifications/unread-count');
export const markRead = (id) => api.patch(`/notifications/${id}/read`);
export const markAllRead = () => api.patch('/notifications/read-all');
