import api, { TOKEN_KEY } from './api.js';

export const login = async (email, password) => {
  const { token, user } = await api.post('/auth/login', { email, password });
  localStorage.setItem(TOKEN_KEY, token);
  return user;
};

export const sendRegistrationCode = (email, mobileNumber) =>
  api.post('/auth/registration-code', { email, mobileNumber });

export const register = async (name, email, password, mobileNumber, otp) => {
  const { token, user } = await api.post('/auth/register', { name, email, password, mobileNumber, otp });
  localStorage.setItem(TOKEN_KEY, token);
  return user;
};

export const fetchMe = () => api.get('/auth/me');
export const logout = () => localStorage.removeItem(TOKEN_KEY);
