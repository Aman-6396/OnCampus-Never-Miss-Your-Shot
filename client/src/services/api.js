import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  headers: { 'Content-Type': 'application/json' }
});

export const TOKEN_KEY = 'oncampus.token';

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * The API wraps every success as { success, data, meta? }. Callers want just
 * `data`; where a response carries `meta` (pagination, filter facets) it is
 * attached as a non-enumerable property so `res.meta` works without the array
 * or object picking up a stray key when spread, mapped or serialised.
 */
function unwrap(body) {
  if (body && typeof body === 'object' && 'success' in body && 'data' in body) {
    const payload = body.data;
    if (body.meta && payload && typeof payload === 'object') {
      Object.defineProperty(payload, 'meta', { value: body.meta, enumerable: false });
    }
    return payload;
  }
  return body;
}

api.interceptors.response.use(
  (res) => unwrap(res.data),
  (err) => {
    const status = err.response?.status;
    if (status === 401 && !window.location.pathname.startsWith('/login')) {
      localStorage.removeItem(TOKEN_KEY);
      window.location.assign('/login');
    }
    return Promise.reject({
      status,
      code: err.response?.data?.error?.code || 'NETWORK_ERROR',
      details: err.response?.data?.error?.details || null,
      message:
        err.response?.data?.error?.message ||
        'We could not reach the placement server. Check your connection and try again.'
    });
  }
);

export default api;
