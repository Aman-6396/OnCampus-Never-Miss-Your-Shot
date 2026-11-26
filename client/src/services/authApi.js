import api, { TOKEN_KEY } from "./api.js";

export const login = async (email, password) => {
  const { token, user } = await api.post("/auth/login", { email, password });
  localStorage.setItem(TOKEN_KEY, token);
  return user;
};

export const requestRegistrationOtp = async (name, email, password, enrollmentNumber) => {
  return api.post("/auth/register", { name, email, password, enrollmentNumber });
};

export const resendRegistrationOtp = async (email) => {
  return api.post("/auth/register/resend-otp", { email });
};

export const register = async (email, otp) => {
  const { token, user } = await api.post("/auth/register/verify-otp", { email, otp });
  localStorage.setItem(TOKEN_KEY, token);
  return user;
};

export const fetchMe = () => api.get("/auth/me");

export const logout = () => localStorage.removeItem(TOKEN_KEY);
