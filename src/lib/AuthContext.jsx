import React, { createContext, useState, useContext, useEffect, useCallback } from "react";
import { loadBootstrap, login as loginRequest, logout as logoutRequest, signup as signupRequest } from "@/api/client";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    refreshSession();
  }, []);

  const refreshSession = useCallback(async () => {
    setIsLoadingAuth(true);
    try {
    const state = await loadBootstrap();
    setUser(state.user);
    setAuthError("");
    } catch (error) {
    setAuthError(error.message);
    setUser(null);
    } finally {
    setIsLoadingAuth(false);
    }
  }, []);

  const login = async (credentials) => {
    try {
    const result = await loginRequest(credentials);
    setUser(result.user);
    setAuthError("");
    return result.user;
    } catch (error) {
    setAuthError(error.message);
    throw error;
    }
  };

  const signup = async (account) => {
    try {
    const result = await signupRequest(account);
    setUser(result.user);
    setAuthError("");
    return result.user;
    } catch (error) {
    setAuthError(error.message);
    throw error;
    }
  };

  const logout = async () => {
    await logoutRequest();
    setUser(null);
    setAuthError("");
  };

  const updateUser = (updatedUser) => {
    setUser(updatedUser);
    setAuthError("");
  };

  return (
    <AuthContext.Provider value={{
    user,
    isAuthenticated: Boolean(user),
    isLoadingAuth,
    isLoadingPublicSettings: false,
    authError,
    logout,
    login,
    signup,
    updateUser,
    refreshSession,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
