import api from './api.js';

export const fetchCompanies = (params) => api.get('/companies', { params });
export const fetchCompany = (id) => api.get(`/companies/${id}`);
export const fetchHistory = (id) => api.get(`/companies/${id}/history`);
export const fetchRounds = (id, params) => api.get(`/companies/${id}/rounds`, { params });
export const fetchCompanyQuestions = (id, params) => api.get(`/companies/${id}/questions`, { params });
export const submitQuestion = (companyId, payload) => api.post(`/companies/${companyId}/questions`, payload);
export const searchQuestions = (params) => api.get('/questions', { params });
