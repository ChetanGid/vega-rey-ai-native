import { AppState, type AppStateStatus, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { QueryClient, focusManager, onlineManager } from "@tanstack/react-query";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import { api, ApiError, type SendBody } from "./api";
import { cacheKv } from "./storage";

/* ------------------------------------------------------------------ *
 * The two wirings the web never needed
 *
 * In a browser react-query listens to window focus and navigator.onLine by
 * itself. React Native has neither, so without these two blocks the app
 * never refetches when you come back to it and queues nothing when the
 * signal drops — it just fails.
 * ------------------------------------------------------------------ */

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    // isInternetReachable is null while it is still being probed; treat that
    // as online so the first launch is not stuck behind a pending check.
    setOnline(!!state.isConnected && state.isInternetReachable !== false);
  }),
);

focusManager.setEventListener((setFocused) => {
  const sub = AppState.addEventListener("change", (status: AppStateStatus) => {
    if (Platform.OS !== "web") setFocused(status === "active");
  });
  return () => sub.remove();
});

/* ------------------------------------------------------------------ *
 * Client
 * ------------------------------------------------------------------ */

const RETRYABLE = (failureCount: number, error: unknown) => {
  // A 4xx will not get better by asking again. Offline (status 0) is handled
  // by onlineManager, which pauses rather than retries.
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Must outlive the persister's maxAge, or restored entries are swept
      // before they are ever read.
      gcTime: 1000 * 60 * 60 * 24,
      retry: RETRYABLE,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: RETRYABLE,
      networkMode: "offlineFirst",
    },
  },
});

/* ------------------------------------------------------------------ *
 * Persistence
 *
 * expo-sqlite's key-value store has a synchronous API, so the persister needs
 * no async wrapper. Everything goes under one key; react-query serialises the
 * whole cache at once.
 * ------------------------------------------------------------------ */

const CACHE_KEY = "vega-rey-query-cache";

export const persister: Persister = {
  persistClient: (client: PersistedClient) => {
    cacheKv.setItemSync(CACHE_KEY, JSON.stringify(client));
  },
  restoreClient: () => {
    const raw = cacheKv.getItemSync(CACHE_KEY);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as PersistedClient;
    } catch {
      cacheKv.removeItemSync(CACHE_KEY);
      return undefined;
    }
  },
  removeClient: () => {
    cacheKv.removeItemSync(CACHE_KEY);
  },
};

/**
 * What survives a restart.
 *
 * Only list endpoints — the ones that make the app open with something on
 * screen instead of a spinner. Approvals and monitoring are deliberately not
 * persisted: a stale budget figure or a decision that was already made is
 * worse than an empty state.
 */
const PERSISTED_PREFIXES = ["tasks", "requests", "conversations", "me", "people", "projects"];

/* ------------------------------------------------------------------ *
 * Offline: a send that survives the signal dropping
 *
 * The composer goes through this mutation rather than calling api.send
 * directly, and the default lives here rather than in the component for one
 * reason: a mutation that was paused offline is persisted, and when the app
 * is restarted the restored mutation has variables but no function. Only a
 * default registered against its key can give it one back. Without this, a
 * queued message is silently lost on the next cold start — which is the one
 * moment the promise "sends when you are back online" has to hold.
 *
 * networkMode "offlineFirst" is what pauses it instead of failing it.
 * ------------------------------------------------------------------ */
export const SEND_KEY = ["chat", "send"] as const;

export type SendVars = { conversationId: string; payload: SendBody };

queryClient.setMutationDefaults(SEND_KEY, {
  mutationFn: ({ conversationId, payload }: SendVars) => api.send(conversationId, payload),
  networkMode: "offlineFirst",
  // The backend de-duplicates on idempotencyKey, so a replay after a dropped
  // connection cannot post the same message twice.
  retry: 2,
});

export const persistOptions = {
  persister,
  maxAge: 1000 * 60 * 60 * 24, // a day; older than that, start clean
  buster: "v1", // bump to throw away every cached entry after a shape change
  dehydrateOptions: {
    shouldDehydrateQuery: ({ queryKey, state }: { queryKey: readonly unknown[]; state: { status: string } }) =>
      state.status === "success" && PERSISTED_PREFIXES.includes(String(queryKey[0])),
    // Queued writes survive too — safe because every send carries an
    // idempotencyKey the backend already de-duplicates on.
    shouldDehydrateMutation: () => true,
  },
};

/** Query keys in one place, so invalidation is never a guess. */
export const keys = {
  me: ["me"] as const,
  models: ["models"] as const,
  tasks: ["tasks", "mine"] as const,
  task: (id: string) => ["tasks", "detail", id] as const,
  teamLive: ["tasks", "live"] as const,
  given: ["tasks", "given"] as const,
  taskApprovals: ["tasks", "approvals"] as const,
  approvals: (status: string) => ["approvals", status] as const,
  approval: (id: string) => ["approvals", "detail", id] as const,
  requests: (q: Record<string, string | undefined>) => ["requests", q] as const,
  request: (id: string) => ["requests", "detail", id] as const,
  requestStats: ["requests", "stats"] as const,
  conversations: ["conversations"] as const,
  messages: (id: string) => ["conversations", id, "messages"] as const,
  monitoring: (days: number) => ["monitoring", days] as const,
  leader: (days: number) => ["leader", days] as const,
  wallet: ["wallet", "mine"] as const,
  allWallets: ["wallet", "all"] as const,
  people: (companyId: string) => ["people", companyId] as const,
  person: (id: string) => ["people", "detail", id] as const,
  projects: ["projects"] as const,
  chatProjects: ["chat-projects"] as const,
  chatProject: (id: string) => ["chat-projects", id] as const,
  hireForm: (companyId: string, hireId: string) => ["hire-form", companyId, hireId] as const,
  companyMembers: (id: string) => ["org", "company", id, "members"] as const,
  project: (id: string) => ["projects", "detail", id] as const,
  projectTasks: (id: string) => ["projects", id, "tasks"] as const,
  addable: (id: string, q: string) => ["projects", id, "addable", q] as const,
  proposals: ["proposals"] as const,
  proposal: (id: string) => ["proposals", "detail", id] as const,
  notifications: ["notifications"] as const,
  trackerStatus: ["tracker", "status"] as const,
  trackerNotifications: ["tracker", "notifications"] as const,
  trackerDepartments: ["tracker", "departments"] as const,
  assignments: ["assignments"] as const,
  routed: ["routed"] as const,
  routedRequest: (id: string) => ["routed", "detail", id] as const,
  agentPeople: (q: string) => ["routed", "people", q] as const,
  mentions: (q: string) => ["mentions", q] as const,
  agent: (q: Record<string, string | undefined>) => ["agent", q] as const,
  agentRequest: (id: string) => ["agent", "detail", id] as const,
  tokenWallets: ["tokens", "wallets"] as const,
  ledger: (departmentId: string) => ["tokens", "ledger", departmentId] as const,
  vegaSettings: ["vega", "settings"] as const,
  vegaDocs: ["vega", "docs"] as const,
  evalCases: ["vega", "cases"] as const,
  evalRuns: ["vega", "runs"] as const,
  traces: ["vega", "traces"] as const,
  trace: (id: string) => ["vega", "traces", id] as const,
  designations: (companyId: string) => ["people", "designations", companyId] as const,
  industries: ["org", "industries"] as const,
  // Workflow 19. Both sit under "org" so one invalidate covers the breakdown
  // screens a new owner or company changes.
  owners: (q: string) => ["org", "owners", q] as const,
  companies: (industryId: string) => ["org", "companies", industryId] as const,
  industry: (id: string) => ["org", "industries", id] as const,
  departments: ["org", "departments"] as const,
  // Freelancer access. The list is fetched once and filtered on the phone, so
  // the status chips do not each cost a round trip; the key carries no status.
  freelancers: ["freelancers"] as const,
  freelancer: (id: string) => ["freelancers", "detail", id] as const,
  freelancerInvites: ["freelancers", "invites"] as const,
  freelanceCatalog: ["freelance", "catalog"] as const,
  budgetHint: (categories: string[]) => ["budget-hint", [...categories].sort().join(",")] as const,
  freelancerOptions: ["freelance", "freelancer-options"] as const,
  payouts: (status: string) => ["payouts", status] as const,
  tickets: (status: string) => ["tickets", status] as const,
  ticket: (id: string) => ["tickets", "detail", id] as const,
  ticketOwners: (id: string) => ["tickets", "detail", id, "owners"] as const,
  budgetApprovals: (filter: string) => ["budget", filter] as const,
  myAccount: ["me", "account"] as const,
  accountOptions: ["auth", "account-options"] as const,
  freelancerMe: ["freelancer", "me"] as const,
  board: ["freelancer", "board"] as const,
  boardTicket: (id: string) => ["freelancer", "board", id] as const,
  myBids: ["freelancer", "bids"] as const,
  freelancerNotifications: ["freelancer", "notifications"] as const,
  myWallet: ["freelancer", "wallet"] as const,
};
