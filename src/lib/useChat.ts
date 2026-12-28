import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onlineManager, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Localization from "expo-localization";
import {
  api,
  errorText,
  modelName,
  newKey,
  readStream,
  OPEN_STATUSES,
  type Message,
  type ModelChoice,
  type RequestSummary,
} from "./api";
import { keys, SEND_KEY, type SendVars } from "./query";
import { markRequestSent } from "./notify";

/** One answer on its way: the status line above it, and the text so far. */
export type Pending = {
  requestId: string;
  status: string;
  display: string;
  text: string;
};

/**
 * The chat thread.
 *
 * Two rules shape this hook.
 *
 * 1. The stream stays out of the query cache. A reply arrives as hundreds of
 *    deltas; pushing each through setQueryData would invalidate, re-render and
 *    re-persist the whole cache every few milliseconds.
 *
 * 2. Nothing is seeded by an effect. The thread on screen is *derived* — the
 *    query's messages plus whatever this session has added — so there is no
 *    copy to keep in step, and no setState in an effect body to cascade from.
 *    Pending rows are created by the stream's own callbacks, or by the send
 *    handler; both are events, not renders.
 *
 * The SSE protocol is the web app's, unchanged:
 *   status  { status, display }   what the engines are doing
 *   delta   { text }              more of the answer
 *   message { message }           a whole message to append
 *   done    { message }           finished; drop the pending row
 */
export function useChat(conversationId: string | null) {
  const qc = useQueryClient();

  /** Messages this session added, kept per conversation so nothing needs clearing. */
  const [added, setAdded] = useState<Record<string, Message[]>>({});
  /* Retry deletes the old answer on the server and names it in
     `removedMessageId`. The thread query still holds it until the next fetch,
     so the id is remembered here and filtered out — otherwise the answer being
     replaced would sit above the replacement until a refetch. */
  const [removed, setRemoved] = useState<Record<string, true>>({});
  /* Good / bad / keep, applied here the moment they are tapped. The server is
     told straight after; if it refuses, the patch is rolled back and said. */
  const [marks, setMarks] = useState<Record<string, { feedback?: "UP" | "DOWN" | null; bookmarked?: boolean }>>({});
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The request the Undo bar is offered for — cleared when it times out. */
  const [lastSent, setLastSent] = useState<{ requestId: string; label: string } | null>(null);
  const [choice, setChoice] = useState<ModelChoice>("VEGA_REY");

  const aborts = useRef<AbortController[]>([]);
  const followed = useRef<Set<string>>(new Set());

  const thread = useQuery({
    queryKey: keys.messages(conversationId ?? ""),
    queryFn: () => api.messages(conversationId!),
    enabled: !!conversationId,
    // The stream owns the thread while it is open; refetching behind it would
    // drop deltas that are not saved yet.
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });

  const models = useQuery({ queryKey: keys.models, queryFn: () => api.models(), staleTime: 1000 * 60 * 30 });

  const messages = useMemo(() => {
    const base = thread.data?.messages ?? [];
    const mine = conversationId ? (added[conversationId] ?? []) : [];
    const seen = new Set(base.map((m) => m.id));
    const all = mine.length ? [...base, ...mine.filter((m) => !seen.has(m.id))] : base;
    return all
      .filter((m) => !removed[m.id])
      .map((m) => (marks[m.id] ? { ...m, ...marks[m.id] } : m));
  }, [thread.data, added, conversationId, removed, marks]);

  const append = useCallback(
    (message: Message) => {
      if (!conversationId) return;
      setAdded((all) => {
        const mine = all[conversationId] ?? [];
        if (mine.some((m) => m.id === message.id)) return all;
        return { ...all, [conversationId]: [...mine, message] };
      });
    },
    [conversationId],
  );

  /** Create the pending row if it is not there yet. Called from events only. */
  const ensure = useCallback((requestId: string, display: string) => {
    setPending((p) => (p[requestId] ? p : { ...p, [requestId]: { requestId, status: "PENDING", display, text: "" } }));
  }, []);

  const drop = useCallback((requestId: string) => {
    setPending((p) => {
      if (!p[requestId]) return p;
      const rest = { ...p };
      delete rest[requestId];
      return rest;
    });
  }, []);

  /** Follow one request's answer until it is saved. Safe to call twice. */
  const follow = useCallback(
    (requestId: string, url: string, display: string) => {
      if (followed.current.has(requestId)) return;
      followed.current.add(requestId);

      const ctrl = new AbortController();
      aborts.current.push(ctrl);

      readStream(
        url,
        (event, data) => {
          // The row is created here, on the first event, rather than before
          // the stream opens — so a resumed answer appears the moment the
          // server says anything, and no render is triggered by an effect.
          ensure(requestId, display);

          if (event === "status") {
            setPending((p) =>
              p[requestId]
                ? {
                    ...p,
                    [requestId]: {
                      ...p[requestId]!,
                      status: String(data.status),
                      display: String(data.display ?? p[requestId]!.display),
                    },
                  }
                : p,
            );
          }
          if (event === "delta") {
            setPending((p) =>
              p[requestId]
                ? { ...p, [requestId]: { ...p[requestId]!, text: p[requestId]!.text + String(data.text) } }
                : p,
            );
          }
          if (event === "message" || event === "done") {
            const m = data.message as Message | null;
            if (m) append(m);
          }
          if (event === "done") {
            drop(requestId);
            followed.current.delete(requestId);
            void qc.invalidateQueries({ queryKey: keys.conversations });
          }
        },
        ctrl.signal,
      ).catch(() => {
        // Aborted, or the connection dropped. The saved answer shows up on the
        // next open; leaving a dead spinner behind would not.
        drop(requestId);
        followed.current.delete(requestId);
      });
    },
    [append, drop, ensure, qc],
  );

  /* Pick up any answer that was already running when the screen opened.
   * This effect only subscribes — it sets no state of its own. */
  const openRequests: RequestSummary[] = useMemo(
    () => (thread.data?.requests ?? []).filter((r) => OPEN_STATUSES.includes(r.status)),
    [thread.data],
  );

  useEffect(() => {
    if (!conversationId) return;
    for (const r of openRequests) {
      follow(r.id, `/conversations/${conversationId}/stream?requestId=${r.id}`, r.statusDetail || "Thinking…");
    }
  }, [conversationId, openRequests, follow]);

  /* Leaving the screen ends every open stream. */
  useEffect(
    () => () => {
      aborts.current.forEach((a) => a.abort());
      aborts.current = [];
      followed.current.clear();
    },
    [],
  );

  /* The send itself. mutationKey only — the function is the default
     registered in query.ts, so a message queued offline still has one after
     a restart. */
  const sender = useMutation<Awaited<ReturnType<typeof api.send>>, Error, SendVars>({
    mutationKey: SEND_KEY,
  });

  /** Messages paused by the network, waiting to go out. */
  const queued = useMutationState({
    filters: { mutationKey: SEND_KEY, predicate: (m) => m.state.isPaused },
    select: (m) => (m.state.variables as SendVars | undefined)?.payload.body ?? "",
  });

  const send = useCallback(
    async (body: string, attachments?: { name: string; data: string }[], mentionEmployeId?: string) => {
      const text = body.trim();
      // A message may be nothing but its files — the server accepts an empty
      // body when something is attached, and the website sends it that way.
      if ((!text && !attachments?.length) || !conversationId || busy) return;
      setBusy(true);
      setError(null);

      /* Fire and continue, rather than await.
       *
       * A paused mutation never settles — that is the point of offlineFirst —
       * so awaiting it would leave the composer disabled for as long as the
       * signal is gone, with no way to type the next message. mutate() with
       * callbacks lets the queue hold the send while the UI carries on. */
      sender.mutate(
        {
          conversationId,
          payload: {
            body: text,
            modelChoice: choice,
            // Already de-duplicated by the backend, which is what makes a send
            // replayed after a dropped connection safe.
            idempotencyKey: newKey(),
            ...(attachments?.length && { attachments }),
            /* Who the @ picked. Without it the server reads the name out of
               the words and can only guess; with it the question is routed
               to that person and comes back as a task draft rather than as
               an answer. */
            ...(mentionEmployeId && { mentionEmployeId }),
            timeZone: Localization.getCalendars()[0]?.timeZone ?? undefined,
          },
        },
        {
          onSuccess: (sent) => {
            setBusy(false);
            // The server decided this was a picture or a task draft: both come
            // back whole, with no stream to follow.
            if ("picture" in sent || "taskDraft" in sent) {
              sent.messages.forEach(append);
              return;
            }
            append(sent.message);
            markRequestSent();
            if (sent.streamUrl) {
              // Pre-seeded here, in an event handler, so the status line is on
              // screen before the first delta arrives.
              ensure(sent.request.id, sent.request.statusDetail || "Thinking…");
              follow(sent.request.id, sent.streamUrl, sent.request.statusDetail || "Thinking…");
              setLastSent({
                requestId: sent.request.id,
                label: `Sent to ${modelName(sent.request.assignedModel) || modelName(choice) || "Vega Rey"}`,
              });
            }
          },
          onError: (e) => {
            setBusy(false);
            setError(errorText(e, "Could not send. Please try again."));
          },
        },
      );

      // Offline the mutation is paused, so neither callback will run until the
      // connection is back. Release the composer now; the queued bar is what
      // reports the message is still waiting.
      if (!onlineManager.isOnline()) setBusy(false);
    },
    [conversationId, busy, choice, append, ensure, follow, sender],
  );

  /* Good, bad, keep.
   *
   * One PATCH carries both fields, so a tap on the star sends `{bookmarked}`
   * alone and a tap on an arrow sends `{feedback}` alone. The screen is
   * changed first and the server told second: the round trip is the only slow
   * part of a one-bit opinion, and waiting for it makes the arrow feel broken.
   * A refusal puts the old value back, rather than leaving a lie on screen. */
  const mark = useCallback(
    (messageId: string, patch: { feedback?: "UP" | "DOWN" | null; bookmarked?: boolean }) => {
      if (!conversationId) return;
      const was = messages.find((m) => m.id === messageId);
      setMarks((all) => ({ ...all, [messageId]: { ...all[messageId], ...patch } }));
      setError(null);
      api.setFeedback(conversationId, messageId, patch).catch(() => {
        setMarks((all) => ({
          ...all,
          [messageId]: {
            ...all[messageId],
            ...(patch.feedback !== undefined && { feedback: was?.feedback ?? null }),
            ...(patch.bookmarked !== undefined && { bookmarked: !!was?.bookmarked }),
          },
        }));
        setError("Could not save that. Please try again.");
      });
    },
    [conversationId, messages],
  );

  /* Ask the same question again.
   *
   * The server removes the old answer and names it back as
   * `removedMessageId`; the new one arrives on a stream like any other. A
   * picture comes back whole instead, with no stream to follow — the same two
   * shapes `send` already handles. 202 is the success here, not 200. */
  const again = useCallback(
    async (messageId: string) => {
      if (!conversationId || busy) return;
      setBusy(true);
      setError(null);
      try {
        const r = await api.retry(conversationId, messageId);
        setRemoved((all) => ({ ...all, [r.removedMessageId]: true }));
        if ("picture" in r) {
          r.messages.forEach(append);
          return;
        }
        ensure(r.request.id, r.request.statusDetail || "Thinking…");
        follow(r.request.id, r.streamUrl, r.request.statusDetail || "Thinking…");
      } catch (e) {
        setError(errorText(e, "Could not ask it again. Please try again."));
      } finally {
        setBusy(false);
      }
    },
    [conversationId, busy, append, ensure, follow],
  );

  /* Undo.
   *
   * api.stop answers { stopping: true } as soon as it accepts the request to
   * stop — which is not the same as having stopped it. Measured against this
   * backend: send, stop immediately, and the request still lands COMPLETED,
   * because the stub model answers in milliseconds. So the only honest answer
   * is to ask the request what became of it and report that. */
  const undo = useCallback(
    async (requestId: string) => {
      if (!conversationId) return false;
      await api.stop(conversationId, requestId).catch(() => null);
      await new Promise((r) => setTimeout(r, 900));
      try {
        const { request } = await api.request(requestId);
        const stopped = request.status === "CANCELLED";
        if (stopped) drop(requestId);
        void qc.invalidateQueries({ queryKey: keys.messages(conversationId) });
        return stopped;
      } catch {
        return false;
      }
    },
    [conversationId, qc, drop],
  );

  const stop = useCallback(async () => {
    const open = Object.keys(pending);
    aborts.current.forEach((a) => a.abort());
    aborts.current = [];
    followed.current.clear();
    setPending({});
    if (!conversationId) return;
    await Promise.all(open.map((requestId) => api.stop(conversationId, requestId).catch(() => null)));
    void qc.invalidateQueries({ queryKey: keys.messages(conversationId) });
  }, [conversationId, pending, qc]);

  /* No classification here, deliberately. The board draws "What Vega Rey read"
     under the message, but GET /conversations/:id/messages returns requests
     through `requestSummary` (chat.service.ts), which carries status, model and
     timings and no classification at all. It is returned by GET /approvals/:id
     and by the monitoring dashboard, so the panel lives on the approval screen
     instead of being faked here. */

  return {
    messages,
    pending: Object.values(pending),
    streaming: Object.keys(pending).length > 0,
    busy,
    error,
    send,
    stop,
    undo,
    mark,
    again,
    queued,
    lastSent,
    clearLastSent: () => setLastSent(null),
    choice,
    setChoice,
    choices: models.data?.choices ?? [],
    loading: thread.isPending && !!conversationId,
    loadError: thread.isError ? errorText(thread.error, "This chat could not be loaded.") : null,
    retry: () => void thread.refetch(),
  };
}
