import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as LocalAuthentication from "expo-local-authentication";
import { api, type Me } from "./api";
import { persister, queryClient } from "./query";
import { forgetConversations } from "./ask";
import { clearSession, setSession, setUnauthorizedHandler } from "./session";
import { getFlag, setFlag } from "./storage";
import { secure } from "./secure";

/* ------------------------------------------------------------------ *
 * Auth
 *
 * Three values live here: the token, who you are, and whether a biometric
 * unlock is required. That is the whole of this app's client state, which is
 * why it is Context and not a store.
 *
 * The token goes in the keychain (see ./secure), never the key-value
 * store — that is a plain file in the app sandbox, readable on a rooted
 * device.
 * ------------------------------------------------------------------ */

const TOKEN_KEY = "vega.session.token";
const BIOMETRIC_KEY = "vega.biometric.enabled";
/* Whether the Face ID offer (workflow 4, step 2) has been answered on this
   device. Separate from BIOMETRIC_KEY: "no" is an answer, and an offer that
   came back every launch would be nagging, not asking. */
const BIOMETRIC_ASKED_KEY = "vega.biometric.asked";

type AuthState = {
  me: Me | null;
  status: "loading" | "signedIn" | "signedOut" | "locked";
  signIn: (loginId: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  unlock: () => Promise<boolean>;
  biometricEnabled: boolean;
  setBiometricEnabled: (on: boolean) => void;
  /** Has this device been offered Face ID yet? */
  biometricAsked: boolean;
  markBiometricAsked: () => void;
  /** Re-read /me after something server-side about you changed. */
  refreshMe: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<AuthState["status"]>("loading");
  const [biometricEnabled, setBio] = useState(() => getFlag(BIOMETRIC_KEY));
  const [biometricAsked, setAsked] = useState(() => getFlag(BIOMETRIC_ASKED_KEY));

  const signOut = useCallback(async () => {
    await api.logout().catch(() => {});
    await secure.remove(TOKEN_KEY);
    clearSession();
    setMe(null);
    setStatus("signedOut");
    /* Three stores, not one. queryClient.clear() empties memory; the persister
       keeps a copy of tasks, requests, people and projects in a plain SQLite
       file, and ask.ts keeps the request-to-conversation map. Clearing only
       memory left both on disk for the next person to sign in on this device.
       removeClient() is called directly rather than trusted to a debounced
       write of the now-empty cache, which would lose the race if the app were
       killed in the next second. */
    queryClient.clear();
    try {
      await persister.removeClient();
    } catch {
      /* A cache file that will not delete must not keep someone signed in. */
    }
    forgetConversations();
  }, []);

  /* A 401 from anywhere in the app lands here. */
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
      setMe(null);
      setStatus("signedOut");
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  /* Restore on cold start. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await secure.get(TOKEN_KEY);
      if (!token) {
        if (!cancelled) setStatus("signedOut");
        return;
      }
      setSession({ token, employeId: null });
      try {
        const { me: who } = await api.me();
        if (cancelled) return;
        setMe(who);
        setSession({ token, employeId: who.id });
        setStatus(biometricEnabled ? "locked" : "signedIn");
      } catch {
        if (cancelled) return;
        clearSession();
        setStatus("signedOut");
      }
    })();
    return () => {
      cancelled = true;
    };
    // biometricEnabled is read once on mount on purpose: flipping the switch
    // later should not re-lock the session you are already in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signIn = useCallback(async (loginId: string, password: string) => {
    const res = await api.login(loginId, password);
    // The backend returns the token in the body as well as setting the cookie,
    // and its middleware reads `Authorization: Bearer` before the cookie
    // (token.service.ts -> tokenFrom). So the native client is a first-class
    // caller: no cookie jar, no backend change.
    await secure.set(TOKEN_KEY, res.token);
    setSession({ token: res.token, employeId: res.me.id });
    setMe(res.me);
    setStatus("signedIn");
  }, []);

  const unlock = useCallback(async () => {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !enrolled) {
      setStatus("signedIn");
      return true;
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock Vega Rey",
      fallbackLabel: "Use passcode",
    });
    if (result.success) setStatus("signedIn");
    return result.success;
  }, []);

  const setBiometricEnabled = useCallback((on: boolean) => {
    setFlag(BIOMETRIC_KEY, on);
    setBio(on);
  }, []);

  const markBiometricAsked = useCallback(() => {
    setFlag(BIOMETRIC_ASKED_KEY, true);
    setAsked(true);
  }, []);

  /* After changing your password the server clears mustChangePassword, and the
     gate in app/index.tsx reads it. Without this the app would send you back to
     the same screen you just finished. */
  const refreshMe = useCallback(async () => {
    const { me: who } = await api.me();
    setMe(who);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      me, status, signIn, signOut, unlock,
      biometricEnabled, setBiometricEnabled,
      biometricAsked, markBiometricAsked, refreshMe,
    }),
    [me, status, signIn, signOut, unlock, biometricEnabled, setBiometricEnabled,
     biometricAsked, markBiometricAsked, refreshMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/**
 * Role checks.
 *
 * The backend already answers this: `me.pages` is the permission map the web
 * app routes on, and `isLeader` / `isFounder` are computed server-side. Reading
 * those is right; pattern-matching role strings in the client is not.
 */
export const useRoles = () => {
  const { me } = useAuth();
  const pages = me?.pages;
  return {
    roles: me?.roles ?? [],
    isFounder: !!me?.isFounder,
    isLeader: !!me?.isLeader,
    isAccounts: !!me?.isAccounts,
    /** Offered an approval to decide — the approvals page is gated on this. */
    canApprove: !!pages?.approvals,
    canSeeMonitoring: !!pages?.monitoring,
    /** The Central Agent's desk. /agent/requests 403s without it. */
    canSeeAgent: !!pages?.agent,
    canSeeTasks: !!pages?.tasks,
    canChat: pages?.chat !== false,
    canSeeRequests: pages?.requests !== false,
    pages,
  };
};
