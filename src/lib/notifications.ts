import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Href } from "expo-router";
import { api, type Notification } from "./api";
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
  return useQuery({
    queryKey: keys.trackerStatus,
    queryFn: () => api.trackerStatus(),
    // Whether another service is wired up does not change minute to minute.
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** "tracker:<id>" — one id space for two feeds, so a row knows where to
 *  send its read receipt. */
const TRACKER = "tracker:";

export function useNotifications() {
  const status = useTrackerStatus();
  const allowed = !!status.data?.allowed;

  const own = useQuery({
    queryKey: keys.notifications,
    queryFn: () => api.notifications(),
    /* The bell is the one place where being a minute stale is visible, and it
       is cheap: one row set, no joins. */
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

  const data = own.data
    ? {
        unreadCount: own.data.unreadCount + (tracker.data?.unread ?? 0),
        notifications: [
          ...own.data.notifications,
          ...(tracker.data?.notifications ?? []).map(
            (n): Notification => ({
              id: `${TRACKER}${n.id}`,
              // Prefixed because the two feeds share a list and "Reminder"
              // on its own does not say which app is reminding you.
              title: `Tracker · ${n.title}`,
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
    isPending: own.isPending,
    isError: own.isError,
    error: own.error,
    refetch: () => {
      void own.refetch();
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
  return (n: Notification) => {
    if (n.readAt) return;
    const now = new Date().toISOString();
    const mark = (x: Notification) => (x.id === n.id ? { ...x, readAt: now } : x);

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

    qc.setQueryData<{ unreadCount: number; notifications: Notification[] }>(keys.notifications, (old) =>
      old ? { unreadCount: Math.max(0, old.unreadCount - 1), notifications: old.notifications.map(mark) } : old,
    );
    void api.readNotifications([n.id]).catch(() => null);
  };
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    /* Both feeds, or the count stays stubbornly above zero after "Mark all
       read" — which is exactly the bug that makes people stop trusting a
       badge. The tracker half is allowed to fail on its own. */
    mutationFn: async () => {
      const mine = await api.readAll();
      await api.trackerRead().catch(() => null);
      return mine;
    },
    onSuccess: () => {
      /* Mark the cache read rather than refetching: the server has just told us
         it marked everything, and the list itself does not change. */
      qc.setQueryData<{ unreadCount: number; notifications: Notification[] }>(
        keys.notifications,
        (old) =>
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
      void qc.invalidateQueries({ queryKey: keys.notifications });
      void qc.invalidateQueries({ queryKey: keys.trackerNotifications });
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
