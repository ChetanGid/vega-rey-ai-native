import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as LocalAuthentication from "expo-local-authentication";
import { api, type FreelancerMe, type Me, type SignInStep, type SignupBody } from "./api";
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
/* Whether the session on this device belongs to a freelancer.

   Staff keep a bearer token in the keychain and the app restores from it. A
   freelancer has no bearer: /freelancer/auth/mfa and /auth/enroll set the
   token as a cookie and leave it out of the body, unlike /auth/login which
   hands it over. The cookie itself is persistent and the platform keeps it, so
   the session survives a restart — but nothing in the app knows it is there.
   This flag is that knowledge, and on cold start it is the reason to ask
   /freelancer/me whether the cookie is still good. */
const FREELANCER_KEY = "vega.session.freelancer";

type AuthState = {
  me: Me | null;
  /** Set instead of `me` when the person signed in is a freelancer. The two are
   *  never both set: they are different accounts with different shapes. */
  freelancer: FreelancerMe | null;
  status: "loading" | "signedIn" | "signedOut" | "locked";
  /** Resolves to null when a staff session has been taken up and the app is
   *  signed in. A freelancer gets no session here: the server answers with the
   *  next step of their own sign-in, and that step is handed back for the
   *  screen to walk. */
  signIn: (loginId: string, password: string) => Promise<SignInStep | null>;
  /** Create an account and come back signed in. */
  signUp: (body: SignupBody) => Promise<void>;
  /** Finish a freelancer's way in — after their code, or after enrolling an
   *  authenticator. Both end with a session the server has already started. */
  adoptFreelancer: (who: FreelancerMe) => void;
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
  const [freelancer, setFreelancer] = useState<FreelancerMe | null>(null);
  const [status, setStatus] = useState<AuthState["status"]>("loading");
  const [biometricEnabled, setBio] = useState(() => getFlag(BIOMETRIC_KEY));
  const [biometricAsked, setAsked] = useState(() => getFlag(BIOMETRIC_ASKED_KEY));

  const signOut = useCallback(async () => {
    /* Whichever kind of session this is, end it on the server too. The
       freelancer one is a cookie: without this call it would outlive the
       sign-out and let the next person on this phone straight back in. */
    await (getFlag(FREELANCER_KEY) ? api.freelancerLogout() : api.logout()).catch(() => {});
    setFlag(FREELANCER_KEY, false);
    setFreelancer(null);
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
      setFreelancer(null);
      setFlag(FREELANCER_KEY, false);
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
        /* No bearer. That is a freelancer's normal state, not an empty one:
           ask the server whether the cookie it set is still good. Anything but
           a yes — expired, signed out elsewhere, cookie cleared by the OS —
           lands on sign-in, which is where it should. */
        if (getFlag(FREELANCER_KEY)) {
          try {
            const { me: who } = await api.freelancerMe();
            if (cancelled) return;
            setFreelancer(who);
            setStatus("signedIn");
            return;
          } catch {
            if (cancelled) return;
            setFlag(FREELANCER_KEY, false);
          }
        }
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

  /* Signing in and signing up end identically: a token in the keychain, a
     session on the client, `me` in memory. The server hands back the same
     pair from /auth/login and /auth/signup, so only the call differs.

     The token comes in the body as well as the cookie, and the backend's
     middleware reads `Authorization: Bearer` before the cookie
     (token.service.ts -> tokenFrom). So the native client is a first-class
     caller: no cookie jar, no backend change. */
  const adopt = useCallback(async (res: { token: string; me: Me }) => {
    await secure.set(TOKEN_KEY, res.token);
    setSession({ token: res.token, employeId: res.me.id });
    setMe(res.me);
    setStatus("signedIn");
  }, []);

  const signIn = useCallback(
    async (loginId: string, password: string) => {
      const res = await api.login(loginId, password);
      /* One endpoint, two kinds of account. The server recognises a
         freelancer and answers with the next step of THEIR sign-in rather
         than a session (auth.service.ts: `return { freelancer: ... }`). That
         road needs a code from an authenticator and ends in a cookie, not a
         bearer; the screen takes it from here.

         Reading res.token off that answer used to raise a TypeError, which
         errorText could not read, so it surfaced as "That login did not work"
         — untrue, and the one message certain to send someone off to reset a
         password that was never wrong. */
      if ("freelancer" in res) return res.freelancer;
      await adopt(res);
      return null;
    },
    [adopt],
  );

  const signUp = useCallback(async (body: SignupBody) => adopt(await api.signup(body)), [adopt]);

  /* No token to keep: the server put it in a cookie. What is kept is the fact
     that it did, so the next cold start knows to look. */
  const adoptFreelancer = useCallback((who: FreelancerMe) => {
    setFlag(FREELANCER_KEY, true);
    setFreelancer(who);
    setMe(null);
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
      me, freelancer, status, signIn, signUp, adoptFreelancer, signOut, unlock,
      biometricEnabled, setBiometricEnabled,
      biometricAsked, markBiometricAsked, refreshMe,
    }),
    [me, freelancer, status, signIn, signUp, adoptFreelancer, signOut, unlock,
     biometricEnabled, setBiometricEnabled,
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
