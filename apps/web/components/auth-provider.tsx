
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type CustomerProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  roles: string[];
};

type AuthContextValue = {
  user: CustomerProfile | null;
  loading: boolean;
  authenticated: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function readProfile(value: unknown): CustomerProfile | null {
  if (!value || typeof value !== "object") return null;

  const root = value as Record<string, unknown>;

  const candidates = [
    root.user,
    root.data,
    (root.data as Record<string, unknown> | undefined)?.user,
    root.profile,
    root,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;

    const item = candidate as Record<string, unknown>;

    if (typeof item.id !== "string") continue;

    const rawRoles = Array.isArray(item.roles) ? item.roles : [];

    const roles = rawRoles
      .map((role) => {
        if (typeof role === "string") return role;
        if (role && typeof role === "object" && "name" in role) {
          return String((role as { name: unknown }).name);
        }
        return "";
      })
      .filter(Boolean);

    if (!roles.includes("CUSTOMER")) return null;

    return {
      id: item.id,
      firstName: typeof item.firstName === "string" ? item.firstName : "",
      lastName: typeof item.lastName === "string" ? item.lastName : "",
      email: typeof item.email === "string" ? item.email : null,
      phone: typeof item.phone === "string" ? item.phone : null,
      roles,
    };
  }

  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) {
        setUser(null);
        return;
      }

      const data: unknown = await response.json();
      setUser(readProfile(data));
    } catch (error) {
      console.error("Auth status error:", error);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
    } finally {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => refreshAuth());
  }, [refreshAuth]);
  
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authenticated: Boolean(user),
        refreshAuth,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
