import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  fetchCurrentUser,
  loginUser,
  registerUser,
  updateCurrentUser,
} from "../api/auth";
import { setUnauthorizedHandler } from "../api/client";
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from "../api/tokenStorage";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    clearStoredToken();
    setUser(null);
  }, []);

  const loadSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const me = await fetchCurrentUser();
      setUser(me);
    } catch {
      clearStoredToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    loadSession();
    return () => setUnauthorizedHandler(null);
  }, [loadSession]);

  const login = useCallback(async (credentials) => {
    const authData = await loginUser(credentials);
    setStoredToken(authData.access_token);
    setUser(authData.user);
    return authData.user;
  }, []);

  const register = useCallback(async (payload) => {
    const authData = await registerUser(payload);
    setStoredToken(authData.access_token);
    setUser(authData.user);
    return authData.user;
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const updated = await updateCurrentUser(payload);
    setUser(updated);
    return updated;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        updateProfile,
        refreshUser: loadSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
