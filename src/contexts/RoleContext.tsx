import { createContext, useContext, useState, useEffect, useRef, ReactNode } from "react";
import api from "@/lib/api";
import { getAuthToken, setAuthToken, clearAuthToken } from "@/lib/tokenStorage";
import { readCache, writeCache, removeCache } from "@/lib/offlineCache";
import { removeAllBookingDrafts } from "@/lib/bookingDraft";
import { useOnReconnect } from "@/hooks/useOnlineStatus";

export type AccountType = "client" | "photographer" | "administrator";
export type AccountStatus = "active" | "suspended" | "deactivated";
export type ApplicationStatus = "draft" | "pending_review" | "revision_requested" | "approved" | "rejected";
export type PhotographerType = "freelancer" | "studio";

// Coarse role kept for backward compatibility with existing route guards.
// Both freelancer and studio photographers currently share the "studio" dashboard route.
export type Role = "client" | "studio" | "admin";

export type PhotographerApplicationInfo = {
  status: ApplicationStatus;
  photographerType: PhotographerType;
  businessName: string | null;
  submittedAt: string | null;
  revisionNotes: string | null;
  rejectionReason: string | null;
};

export type User = {
  id: string;
  name: string;
  email: string;
  accountType: AccountType;
  accountStatus: AccountStatus;
  role: Role;
  application: PhotographerApplicationInfo | null;
  profilePhotoUrl: string | null;
  phoneNumber?: string | null;
  emailVerified?: boolean;
};

type RoleContextType = {
  user: User | null;
  role: Role | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<User>;
  setUserFromRegistration: (rawUser: any, token?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshApplication: () => Promise<void>;
  refreshProfilePhoto: (url: string | null) => void;
  refreshEmailVerification: () => Promise<boolean>;
  // One-shot flag consumed by ProtectedRoute so it can tell "user just clicked
  // Logout" apart from "unauthenticated visitor hit a guarded route" — the two
  // cases were both showing an auth toast on top of the logout success toast.
  consumeJustLoggedOut: () => boolean;
};



const RoleContext = createContext<RoleContextType | undefined>(undefined);

// Copy of the logged-in CLIENT, used only when the server can't be reached.
const SAVED_USER_KEY = "auth:client";

// Clients have no dashboard anymore — "/" (the public Home page, personalized
// via the navbar) IS their home. Studio/admin are unchanged.
export const getRoleDashboardPath = (role: string) => {
  if (role === "admin") return "/admin";
  if (role === "studio") return "/studio";
  return "/";
};

/** Status-aware post-login/post-registration destination. Prefer this over getRoleDashboardPath. */
export const getPostLoginPath = (user: User): string => {
  if (user.accountType === "administrator") return "/admin";
  if (user.accountType === "client") return "/bookings";

  // photographer
  const status = user.application?.status;
  if (status === "approved") return "/studio";
  if (!status || status === "draft") return "/register?continue=true";
  return "/photographer/status"; // pending_review, revision_requested, rejected
};

function deriveRole(accountType: AccountType): Role {
  if (accountType === "administrator") return "admin";
  if (accountType === "photographer") return "studio";
  return "client";
}

async function fetchApplication(): Promise<PhotographerApplicationInfo | null> {
  // Retry transient failures. Only a 404 means "no application".
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await api.get("/photographer/application");
      const app = res.data?.data ?? res.data;
      if (!app) return null;
      return {
        status: app.status,
        photographerType: app.photographer_type,
        businessName: app.business_name ?? null,
        submittedAt: app.submitted_at ?? null,
        revisionNotes: app.revision_notes ?? null,
        rejectionReason: app.rejection_reason ?? null,
      };
    } catch (err: any) {
      if (err?.response?.status === 404) return null;
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  return null;
}

async function fetchProfilePhoto(accountType: AccountType): Promise<string | null> {
  try {
    const path = accountType === "photographer" ? "/photographer/profile" : "/client/profile";
    const res = await api.get(path);
    const profile = res.data?.data ?? res.data;
    return profile?.profile_photo_url ?? null;
  } catch {
    return null;
  }
}

async function buildUser(rawUser: any, options: { skipPhoto?: boolean } = {}): Promise<User> {
  const accountType = rawUser.account_type as AccountType;

  // Run both requests at the same time instead of one after the other.
  // skipPhoto lets the app start without waiting for the photo (it loads later in the background).
  const [application, profilePhotoUrl] = await Promise.all([
    accountType === "photographer" ? fetchApplication() : Promise.resolve(null),
    accountType !== "administrator" && !options.skipPhoto ? fetchProfilePhoto(accountType) : Promise.resolve(null),
  ]);

  return {
    id: String(rawUser.id),
    name: rawUser.name,
    email: rawUser.email,
    accountType,
    accountStatus: rawUser.account_status as AccountStatus,
    role: deriveRole(accountType),
    application,
    profilePhotoUrl,
    phoneNumber: rawUser.phone_number ?? null,
    emailVerified: Boolean(rawUser.email_verified_at),
  };
}

export function RoleProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const justLoggedOutRef = useRef(false);
  // True while we are showing the saved client because /auth/me was unreachable.
  const usingSavedUserRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    if (user.accountType === "client") writeCache(SAVED_USER_KEY, user);
    else removeCache(SAVED_USER_KEY);
  }, [user]);

  // Back online: confirm the saved login with the server. A 401 is handled in lib/api.ts.
  useOnReconnect(async () => {
    if (!usingSavedUserRef.current || !getAuthToken()) return;
    try {
      const res = await api.get("/auth/me");
      const nextUser = await buildUser(res.data?.data ?? res.data, { skipPhoto: true });
      usingSavedUserRef.current = false;
      if (nextUser.accountStatus !== "active") {
        clearAuthToken();
        removeCache(SAVED_USER_KEY);
        setUser(null);
        return;
      }
      setUser((prev) => ({ ...nextUser, profilePhotoUrl: prev?.profilePhotoUrl ?? null }));
    } catch {
      // Still unreachable; try again on the next reconnect.
    }
  });

  // On app load: if a token exists, ask the backend who we are (source of truth),
  // rather than trusting whatever was last cached in localStorage.
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const token = getAuthToken();
      if (!token) {
        removeCache(SAVED_USER_KEY);
        setIsLoading(false);
        return;
      }

      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const res = await api.get("/auth/me");
          const rawUser = res.data?.data ?? res.data;
          const nextUser = await buildUser(rawUser, { skipPhoto: true });
          if (nextUser.accountStatus !== "active") {
            // Suspended/deactivated since the last visit: drop the stale token.
            clearAuthToken();
            removeCache(SAVED_USER_KEY);
            if (!cancelled) {
              setUser(null);
              setIsLoading(false);
            }
            return;
          }
          if (!cancelled) {
            setUser(nextUser);
            setIsLoading(false);
            // Load the profile photo in the background so it doesn't delay the page.
            if (nextUser.accountType !== "administrator") {
              fetchProfilePhoto(nextUser.accountType).then((url) => {
                if (!cancelled) setUser((prev) => (prev ? { ...prev, profilePhotoUrl: url } : prev));
              });
            }
          }
          return;
        } catch (err: any) {
          const status = err?.response?.status;
          console.error("[auth bootstrap] /auth/me failed:", status, err?.message);

          // Only a 401 means the token is really invalid/expired -> log out.
          if (status === 401) {
            clearAuthToken();
            removeCache(SAVED_USER_KEY);
            break;
          }
          // No answer or a server error: stay signed in with the saved client.
          const unreachable = !status || status === 429 || status >= 500;
          if (unreachable && (!navigator.onLine || attempt === maxAttempts)) {
            const saved = readCache<User>(SAVED_USER_KEY);
            if (saved) {
              usingSavedUserRef.current = true;
              if (!cancelled) {
                setUser(saved);
                setIsLoading(false);
              }
              return;
            }
          }
          // Anything else (network, 429, 5xx): keep the token and retry.
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 500 * attempt));
          }
        }
      }

      if (!cancelled) {
        setUser(null);
        setIsLoading(false);
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = async (email: string, password: string): Promise<User> => {
    // Throws on invalid credentials OR suspended/deactivated account —
    // the backend enforces this in AuthController::login before issuing a token.
    const res = await api.post("/auth/login", { email, password });
    const payload = res.data?.data ?? res.data;

    setAuthToken(payload.token);

    let nextUser: User;
    try {
      nextUser = await buildUser(payload.user);
    } catch (err) {
      clearAuthToken(); // don't leave a half-logged-in token behind
      throw err;
    }
    setUser(nextUser);
    return nextUser;
  };

  const logout = async () => {
    justLoggedOutRef.current = true;
    try {
      // Token must still be present so the request is authenticated.
      await api.post("/auth/logout");
    } catch {
      // Even if the server call fails, the user should still be signed out locally.
    } finally {
      if (user) removeAllBookingDrafts(user.id);
      removeCache(SAVED_USER_KEY);
      usingSavedUserRef.current = false;
      clearAuthToken();
      setUser(null);
    }
  };

  const consumeJustLoggedOut = () => {
    const wasJustLoggedOut = justLoggedOutRef.current;
    justLoggedOutRef.current = false;
    return wasJustLoggedOut;
  };

  // Takes the raw backend user object (as returned by UserResource) plus the
  // token issued at registration, and builds a full User the same way login() does —
  // so freshly registered accounts get accountType/accountStatus/application populated
  // instead of a partial object.
  const setUserFromRegistration = async (rawUser: any, token?: string) => {
    if (token) {
      setAuthToken(token);
    }
    const nextUser = await buildUser(rawUser);
    setUser(nextUser);
  };

  const refreshApplication = async () => {
    if (!user || user.accountType !== "photographer") return;
    try {
      const application = await fetchApplication();
      setUser((prev) => (prev ? { ...prev, application } : prev));
    } catch {
      // keep current application info if the refresh fails
    }
  };

  // Asks the backend whether the email is verified now. Used by the
  // "verify your email" card so it disappears once the link is clicked.
  const refreshEmailVerification = async (): Promise<boolean> => {
    try {
      const res = await api.get("/auth/me");
      const raw = res.data?.data ?? res.data;
      const verified = Boolean(raw?.email_verified_at);
      setUser((prev) => (prev ? { ...prev, emailVerified: verified, email: raw?.email ?? prev.email } : prev));
      return verified;
    } catch {
      return false;
    }
  };

  const refreshProfilePhoto = (url: string | null) => {
    setUser((prev) => (prev ? { ...prev, profilePhotoUrl: url } : prev));
  };

  return (
    <RoleContext.Provider
      value={{ user, role: user?.role || null, isLoading, login, setUserFromRegistration, logout, refreshApplication, refreshProfilePhoto, refreshEmailVerification, consumeJustLoggedOut }}
    >
      {children}
    </RoleContext.Provider>
  );
}

export const useRole = () => {
  const context = useContext(RoleContext);
  if (!context) throw new Error("useRole must be used within a RoleProvider");
  return context;
};
