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
 * The links are the web app's routes — the outbox worker writes them once for
 * both clients (notifications/outbox-worker.ts). Rather than change the server
 * for the phone, they are translated here, which also keeps the two apps on one
 * set of links.
 *
 *   /chat/<id>              -> /chat/[id]
 *   /tasks?task=<id>        -> /task/[id]
 *   /projects/<id>          -> /project/[id]
 *   /approvals?open=<id>    -> /approval/[id]
 *   /wallet                 -> /wallet (your payout balance)
 *   /tokens                 -> /tokens (department token wallets)
 *
 *   /assignments            -> /questions
 *   /routed                 -> /routed
 *   /proposals              -> /proposals
 *
 * Hiring is not here. The four hands — request, approve, open, register —
 * are all built, but the outbox worker has no text() case for any of them,
 * so the server emits no notification to translate. When it does, its link
 * goes in this list; until then a hiring approval is found by opening the
 * seat, not by being told.
 *
 * A link this app has no screen for returns null, and the row says so (see
 * `unbuiltNote`) instead of navigating nowhere.
 */
export function hrefFor(link: string | null): Href | null {
  if (!link) return null;
  const [path, query] = link.split("?");
  const params = new URLSearchParams(query ?? "");

  const chat = /^\/chat\/([^/?]+)$/.exec(path ?? "");
  if (chat) return { pathname: "/chat/[id]", params: { id: chat[1]! } };

  const project = /^\/projects\/([^/?]+)$/.exec(path ?? "");
  if (project) return { pathname: "/project/[id]", params: { id: project[1]! } };

  if (path === "/tasks") {
    const task = params.get("task");
    return task ? { pathname: "/task/[id]", params: { id: task } } : "/(tabs)/tasks";
  }

  if (path === "/approvals") {
    const open = params.get("open");
    return open ? { pathname: "/approval/[id]", params: { id: open } } : null;
  }

  if (path === "/assignments") return "/questions";

  /* request.routed is the only event that uses this link, and it carries no
     id — the queue is where it belongs. */
  if (path === "/routed") return "/routed";

  /* Two different wallets. /tokens is a department's token balance, which is
     what a low-balance alert is about; /wallet is the person's own payout
     balance in rupees. Sending a token alert to the payout screen was wrong
     and is fixed now that the token screens exist. */
  if (path === "/tokens") return "/tokens";
  if (path === "/wallet") return "/wallet";

  /* Every proposal event — a new offer, an approval, a request to verify —
     sends this same link with no id on it, so the list is as close as the
     server lets us get. The "Waiting for me" chip is there for the rest. */
  if (path === "/proposals") return "/proposals";

  return null;
}

/**
 * What the row says when there is nowhere to send it.
 *
 * This used to return null in every case, which turned the screen's "Web
 * only" pill and its explanation into dead code and left any row the app
 * could not open as a tap that did nothing and said nothing. The links the
 * backend emitted when it was written all resolved, so nothing showed it —
 * but the next kind the backend adds lands here before it lands in
 * `hrefFor`, which is the whole reason this exists.
 *
 * `hrefFor` is the authority: whatever it turns down has no screen here.
 * A notification carrying no link at all is just something we were told, and
 * promises nothing, so it says nothing.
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
