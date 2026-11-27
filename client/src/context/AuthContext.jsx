import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import * as authApi from '../services/authApi.js';
import { TOKEN_KEY } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return setLoading(false);
    authApi
      .fetchMe()
      .then(setUser)
      .catch(() => authApi.logout())
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (email, password) => {
    const u = await authApi.login(email, password);
    setUser(u);
    return u;
  }, []);

  const requestSignUpOtp = useCallback(
    (name, email, password, enrollmentNumber) =>
      authApi.requestRegistrationOtp(name, email, password, enrollmentNumber),
    [],
  );

  const resendSignUpOtp = useCallback(
    (email) => authApi.resendRegistrationOtp(email),
    [],
  );

  const signUp = useCallback(async (email, otp) => {
    const u = await authApi.register(email, otp);
    setUser(u);
    return u;
  }, []);

  const signOut = useCallback(() => {
    authApi.logout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, requestSignUpOtp, resendSignUpOtp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
