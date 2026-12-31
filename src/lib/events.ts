import { useEffect } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { readStream } from "./api";
import { keys } from "./query";
import { useAuth } from "./auth";

/**
 * GET /api/v1/events — the bell and the request lists, pushed rather than asked for.
 *
 * Measured against the route rather than assumed: it opens with a `ready`
 * event, then sends anything on this person's own channel (a notification as
 * the outbox writes it) and a `request` event for every request this person is
 * allowed to see — their own, those sent to them, and, for a leader, their
 * people's.
 *
 * This does not replace the polling. Every list that wanted to be fresh still
 * has its own staleTime and its own interval, and they stay: a stream that
 * drops on a train is a stream that silently stops telling you things, and a
 * screen that has quietly stopped updating is worse than one that is a minute
 * behind. What the stream buys is the minute.
 *
 * One connection for the whole app, opened where the session is, closed when
 * the app goes to the background — a phone should not hold a socket open to
 * hear about work while its owner is not looking at it.
 */
export function useLiveEvents() {
  const qc = useQueryClient();
  const { status, freelancer } = useAuth();
  /* Two streams, one per kind of account, and a session is only ever one of
     them. /events is staff-only; a freelancer opening it would be refused
     every second, with a widening gap, for as long as the app was open. */
  const free = !!freelancer;

  useEffect(() => {
    if (status !== "signedIn") return;
    let stop = false;
    let abort: AbortController | null = null;

    const open = async () => {
      /* Reconnect with a widening gap, so a backend that is down does not get
         hammered by every phone that has the app open. */
      let wait = 1000;
      while (!stop) {
        abort = new AbortController();
        try {
          await readStream(
            free ? "/freelancer/events" : "/events",
            (event) => {
              if (event === "ready") {
                wait = 1000;
                return;
              }
              if (free) {
                /* A freelancer's channel carries their own work. The board
                   and the bids are what change under them, and the bell is
                   what says why. */
                void qc.invalidateQueries({ queryKey: keys.freelancerNotifications });
                void qc.invalidateQueries({ queryKey: keys.board });
                void qc.invalidateQueries({ queryKey: keys.myBids });
                return;
              }
              if (event === "request") {
                /* keys.requests is keyed by its filters, so the prefix is
                   what invalidates every requests list at once. */
                void qc.invalidateQueries({ queryKey: ["requests"] });
                void qc.invalidateQueries({ queryKey: keys.assignments });
                void qc.invalidateQueries({ queryKey: keys.routed });
                return;
              }
              /* Everything else on the person's own channel is something they
                 are meant to be told about. The bell is the one list that must
                 reflect it immediately; the rest catch up on their own. */
              void qc.invalidateQueries({ queryKey: keys.notifications });
            },
            abort.signal,
          );
        } catch {
          /* A dropped stream is normal — a sleeping phone, a changed network.
             It is not an error to show anyone. */
        }
        if (stop) return;
        await new Promise((r) => setTimeout(r, wait));
        wait = Math.min(wait * 2, 30_000);
      }
    };

    void open();

    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") abort?.abort();
    });

    return () => {
      stop = true;
      sub.remove();
      abort?.abort();
    };
  }, [status, free, qc]);
}
