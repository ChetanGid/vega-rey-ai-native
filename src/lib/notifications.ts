import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Href } from "expo-router";
import { api, type Notification } from "./api";
import { useAuth } from "./auth";
import { keys } from "./query";

/* The bell.
 *
 * Three endpoints, all probed live before this was written:
 *   GET  /notifications?unread=&limit=   -> { unreadCount, notifications[] }
 *   POST /notifications/read  { ids? }   -> { marked }
 *   GET  /events (SSE)                   -> live; see ./events.ts, which holds
 *                                           one open and invalidates this query
 *                                           as things arrive. The staleTime
 *                                           below stays as the fallback for
 *                                           when that stream is down.
 *
 * `limit` is validated server-side to 1..200 — 0 is a 400, so nothing here
 * ever sends one.
 * ------------------------------------------------------------------ */

/* The Tracker's own notifications, folded into the bell.
 *
 * Vega Rey is not the only thing that tells this person something: the
 * Tracker runs beside it and keeps its own feed. The website merges the two
 * into one bell, and a phone that showed only half of them would quietly be
 * the less trustworthy of the two clients.
 *
 * Three calls, all measured on the running server:
 *   GET  /tracker/status             -> { connected, allowed }
 *   GET  /tracker/notifications      -> { unread, notifications[] }
 *   POST /tracker/notifications/read -> { ids? }
 *
 * The last two answer 404 TRACKER_OFF when the tracker is not connected —
 * which is what this deployment does today — so status is asked first and
 * the rest are not called at all unless it says `allowed`. That is the
 * difference between "nothing to show" and an error on a screen whose whole
 * job is to be reliable. */
export function useTrackerStatus() {
  /* Staff only. The Tracker is a colleague's tool and a freelancer has no
     session for it, so asking would be a 401 on every bell they open. */
  const { freelancer, status } = useAuth();
  return useQuery({
    queryKey: keys.trackerStatus,
    queryFn: () => api.trackerStatus(),
    enabled: status === "signedIn" && !freelancer,
    // Whether another service is wired up does not change minute to minute.
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** "tracker:<id>" — one id space for two feeds, so a row knows where to
 *  send its read receipt. */
const TRACKER = "tracker:";

/** Which bell this session has. The two are separate feeds on separate
 *  endpoints, and a session is only ever one of them. */
function useFeed() {
  const { freelancer, status } = useAuth();
  const on = status === "signedIn";
  return { staff: on && !freelancer, free: on && !!freelancer };
}

/* The bell, for whichever kind of account is signed in.
 *
 * Two feeds, never both. Staff read /notifications and have the Tracker's
 * own feed folded in beside it; a freelancer reads /freelancer/notifications
 * and has no Tracker. They are not two views of one list: the staff endpoint
 * 401s for a freelancer, so a freelancer's bell was empty until this existed
 * — every bid picked, every award to answer, every payment, unsaid.
 *
 * One hook rather than two, because every caller — the bell, the screen, the
 * row in the profile tab — wants "this person's notifications" and should
 * not have to know which kind of person is holding the phone.
 */
export function useNotifications() {
  const { staff, free } = useFeed();
  const trackerStatus = useTrackerStatus();
  const allowed = staff && !!trackerStatus.data?.allowed;

  const own = useQuery({
    queryKey: keys.notifications,
    queryFn: () => api.notifications(),
    enabled: staff,
    /* The bell is the one place where being a minute stale is visible, and it
       is cheap: one row set, no joins. */
    staleTime: 30_000,
  });

  const mine = useQuery({
    queryKey: keys.freelancerNotifications,
    queryFn: () => api.freelancerNotifications(),
    enabled: free,
    staleTime: 30_000,
  });

  const tracker = useQuery({
    queryKey: keys.trackerNotifications,
    queryFn: () => api.trackerNotifications(),
    enabled: allowed,
    staleTime: 30_000,
    /* A tracker that falls over must not take the bell down with it. The
       error is swallowed here and the merge below simply has nothing to
       add — Vega Rey's own notifications still arrive. */
    retry: false,
  });

  const feed = free ? mine : own;

  const data = feed.data
    ? {
        unreadCount: feed.data.unreadCount + (tracker.data?.unread ?? 0),
        notifications: [
          ...feed.data.notifications,
          ...(tracker.data?.notifications ?? []).map(
            (n): Notification => ({
              id: `${TRACKER}${n.id}`,
              // Prefixed because the two feeds share a list and "Reminder"
              // on its own does not say which app is reminding you.
              title: `Tracker \u00b7 ${n.title}`,
              body: n.body,
              /* The tracker's links are its own app's routes and this app
                 has no screen for any of them; a row with no link says so
                 rather than navigating nowhere. */
              link: null,
              readAt: n.read ? n.createdAt : null,
              createdAt: n.createdAt,
            }),
          ),
        ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      }
    : undefined;

  return {
    data,
    /** Which bell this is. The screen says different things when it is empty,
     *  because the two accounts are told about different work. */
    kind: free ? ("freelancer" as const) : ("staff" as const),
    /* isLoading, never isPending: whichever feed this session does not use is
       disabled, and a disabled query sits in `pending` for the life of the
       screen. */
    loading: feed.isLoading,
    isError: feed.isError,
    error: feed.error,
    refetch: () => {
      void feed.refetch();
      if (allowed) void tracker.refetch();
    },
    /** True when the tracker is wired up but its feed would not load. */
    trackerDown: allowed && tracker.isError,
  };
}

/** One row, read because it was opened.
 *
 * The website does this on every click, so a notification you have acted on
 * stops being unread. Here it was only ever "mark all read", which meant
 * opening the thing a notification was about left the dot beside it — and a
 * count that does not come down for work you have done is a count people
 * stop reading.
 *
 * The cache is marked first and the request goes after, because the screen
 * is about to navigate away: waiting for the server would mean the row still
 * looked unread for the moment you could see it. A failure here costs the
 * next refetch putting the dot back, which is the right way round.
 */
export function useMarkRead() {
  const qc = useQueryClient();
  const { free } = useFeed();

  return (n: Notification) => {
    if (n.readAt) return;
    const now = new Date().toISOString();

    if (n.id.startsWith(TRACKER)) {
      qc.setQueryData<{ unread: number; notifications: { id: string; read: boolean }[] }>(
        keys.trackerNotifications,
        (old) =>
          old
            ? {
                unread: Math.max(0, old.unread - 1),
                notifications: old.notifications.map((x) =>
                  `${TRACKER}${x.id}` === n.id ? { ...x, read: true } : x,
                ),
              }
            : old,
      );
      void api.trackerRead([n.id.slice(TRACKER.length)]).catch(() => null);
      return;
    }

    const key = free ? keys.freelancerNotifications : keys.notifications;
    qc.setQueryData<{ unreadCount: number; notifications: Notification[] }>(key, (old) =>
      old
        ? {
            unreadCount: Math.max(0, old.unreadCount - 1),
            notifications: old.notifications.map((x) => (x.id === n.id ? { ...x, readAt: now } : x)),
          }
        : old,
    );
    void (free ? api.freelancerReadNotifications([n.id]) : api.readNotifications([n.id])).catch(() => null);
  };
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  const { staff, free } = useFeed();
  const key = free ? keys.freelancerNotifications : keys.notifications;

  return useMutation({
    /* Both feeds for staff, or the count stays stubbornly above zero after
       "Mark all read" — which is exactly the bug that makes people stop
       trusting a badge. The tracker half is allowed to fail on its own, and
       a freelancer has no tracker half. */
    mutationFn: async () => {
      const done = await (free ? api.freelancerReadAll() : api.readAll());
      if (staff) await api.trackerRead().catch(() => null);
      return done;
    },
    onSuccess: () => {
      /* Mark the cache read rather than refetching: the server has just told us
         it marked everything, and the list itself does not change. */
      qc.setQueryData<{ unreadCount: number; notifications: Notification[] }>(key, (old) =>
        old
          ? {
              unreadCount: 0,
              notifications: old.notifications.map((n) => ({
                ...n,
                readAt: n.readAt ?? new Date().toISOString(),
              })),
            }
          : old,
      );
      void qc.invalidateQueries({ queryKey: key });
      if (staff) void qc.invalidateQueries({ queryKey: keys.trackerNotifications });
    },
  });
}

/**
 * Where a notification goes.
 *
 * The links are the website's own routes. One outbox writes them for both
 * clients (notifications/outbox-worker.ts, plus proposals.service.ts, which
 * writes its own), so rather than ask the server to learn about a phone they
 * are translated here and the two apps stay on one set of links.
 *
 * This used to know nine of them and answer null to everything else, and a
 * null means the row does not move when it is tapped. That is the bug this
 * table exists to stop: the website opens the thing, and the phone sat there.
 * So the whole of the website's route vocabulary is here now — read off its
 * own shell bundle — mapped to the screen this app has for it. A link with
 * no screen here still answers null, and the row then says so.
 *
 * Two shapes, because the website uses both: a record's own page
 * (/projects/:id) and a list page carrying the record in the query
 * (/tasks?task=, /approvals?open=). Where the list form is used, the id is
 * taken when it is there and the list is opened when it is not, which is
 * better than refusing to move at all.
 */
export function hrefFor(link: string | null): Href | null {
  if (!link) return null;

  const [rawPath, query] = link.split("?");
  const params = new URLSearchParams(query ?? "");
  /* An absolute link and a trailing slash both turn up in hand-written
     notifications, and neither should cost somebody their tap. */
  const path = (rawPath ?? "").replace(/^https?:\/\/[^/]+/, "").replace(/\/+$/, "") || "/";

  /** The first of these query keys that carries something. */
  const q = (...names: string[]) => {
    for (const n of names) {
      const v = params.get(n);
      if (v) return v;
    }
    return null;
  };

  /** /thing/:id, but not /thing/<a word this app routes somewhere else>. */
  const idAfter = (head: string, ...notIds: string[]) => {
    const m = new RegExp(`^/${head}/([^/]+)$`).exec(path);
    const id = m?.[1];
    return id && !notIds.includes(id) ? id : null;
  };

  // ── One record ────────────────────────────────────────────────────
  const chat = idAfter("chat");
  if (chat) return { pathname: "/chat/[id]", params: { id: chat } };

  const chatProject = idAfter("chat-projects");
  if (chatProject) return { pathname: "/chat-project/[id]", params: { id: chatProject } };

  const project = idAfter("projects");
  if (project) return { pathname: "/project/[id]", params: { id: project } };

  const proposal = idAfter("proposals");
  if (proposal) return { pathname: "/proposal/[id]", params: { id: proposal } };

  /* "stats" is a page of its own on both clients, not a request's id. */
  const request = idAfter("requests", "stats");
  if (request) return { pathname: "/request/[id]", params: { id: request } };

  const routedOne = idAfter("routed");
  if (routedOne) return { pathname: "/routed/[id]", params: { id: routedOne } };

  const task = idAfter("tasks");
  if (task) return { pathname: "/task/[id]", params: { id: task } };

  /* "new" is the form, which a notification has no reason to send anybody
     to, and which is not a ticket id. */
  const ticket = idAfter("tickets", "new");
  if (ticket) return { pathname: "/ticket/[id]", params: { id: ticket } };

  const wallet = idAfter("tokens");
  if (wallet) return { pathname: "/tokens/[id]", params: { id: wallet } };

  const person = idAfter("employees");
  if (person) return { pathname: "/person/[id]", params: { id: person } };

  const industry = idAfter("industries");
  if (industry) return { pathname: "/org/[industry]", params: { industry } };

  const freelanceTicket = /^\/freelancer\/tickets\/([^/]+)$/.exec(path)?.[1];
  if (freelanceTicket) return { pathname: "/freelancer/ticket/[id]", params: { id: freelanceTicket } };

  // ── A list, sometimes with the record named in the query ──────────
  if (path === "/tasks") {
    const one = q("task");
    return one ? { pathname: "/task/[id]", params: { id: one } } : "/(tabs)/tasks";
  }
  if (path === "/approvals") {
    const one = q("open", "approval");
    return one ? { pathname: "/approval/[id]", params: { id: one } } : "/approvals";
  }
  if (path === "/requests") {
    const one = q("request", "open");
    return one ? { pathname: "/request/[id]", params: { id: one } } : "/(tabs)/requests";
  }
  if (path === "/proposals") {
    const one = q("proposal", "open");
    return one ? { pathname: "/proposal/[id]", params: { id: one } } : "/proposals";
  }
  if (path === "/routed") {
    const one = q("item", "open");
    return one ? { pathname: "/routed/[id]", params: { id: one } } : "/routed";
  }
  if (path === "/tickets") {
    const one = q("ticket", "open");
    return one ? { pathname: "/ticket/[id]", params: { id: one } } : "/tickets";
  }

  // ── A page, under another name on one of the two clients ──────────
  /* The conversation list. Every /chat/:id above is one conversation; this
     is the tab they all live on, and it fell through to "Web only". */
  if (path === "/chat") return "/(tabs)/chat";
  if (path === "/assignments") return "/questions";
  if (path === "/employees") return "/people";
  if (path === "/industries") return "/org";
  if (path === "/vega-control") return "/vega";
  if (path === "/freelancer" || path === "/freelancer/tickets") return "/freelancer/(tabs)/board";
  if (path === "/freelancer/bids") return "/freelancer/(tabs)/bids";
  if (path === "/freelancer/wallet") return "/freelancer/(tabs)/wallet";
  if (path === "/freelancer/profile") return "/freelancer/(tabs)/account";

  // ── A page this app calls the same thing ──────────────────────────
  /* Two different wallets, and they were confused once: /tokens is a
     department's token balance, which is what a low-balance alert is about;
     /wallet is the person's own payout balance in rupees. */
  const same: Record<string, Href> = {
    "/agent": "/agent",
    "/chat-projects": "/chat-projects",
    "/freelancers": "/freelancers",
    "/monitoring": "/monitoring",
    "/payouts": "/payouts",
    "/projects": "/projects",
    /* The two words the id matchers above step over, because they are pages
       and not records. Both have a screen here. */
    "/requests/stats": "/requests/stats",
    "/tickets/new": "/ticket/new",
    "/tokens": "/tokens",
    "/wallet": "/wallet",
    "/welcome": "/welcome",
  };
  return same[path] ?? null;
}

/**
 * What the row says when there is nowhere to send it.
 *
 * `hrefFor` is the authority: whatever it turns down has no screen here, and
 * the row says so rather than being a tap that does nothing. A notification
 * carrying no link at all is just something we were told. It promises
 * nothing, so it says nothing.
 */
export function unbuiltNote(n: Notification): string | null {
  if (n.id.startsWith(TRACKER)) return "This one is the Tracker's. Open it there.";
  if (!n.link) return null;
  return hrefFor(n.link) ? null : "There is no screen for this in the app yet. It is on the web.";
}

/** Group heading, so a long list is not one undifferentiated column. */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return "Today";
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  if (same(d, yest)) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}
