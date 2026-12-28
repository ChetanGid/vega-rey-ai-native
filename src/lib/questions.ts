import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, readStream, type Assignment, type ModelChoice } from "./api";
import { keys } from "./query";

/* Workflow 7 — questions people sent you with @.
 *
 * GET /assignments returns a flat list. `open=true` is only the live ones;
 * `open=false` is everything, not "the closed ones" — measured, not assumed:
 *   priya open=true  -> 1 (OFFERED)
 *   priya open=false -> 2 (OFFERED + ANSWERED)
 *
 * The board groups the list by the person who asked, because that is how it
 * reads on a phone: one thread per colleague, not one row per question.
 * ------------------------------------------------------------------ */

/** OFFERED or ACCEPTED: the question is still on you. */
export const isOpen = (a: Assignment) => a.status === "OFFERED" || a.status === "ACCEPTED";

export interface Thread {
  askerId: string;
  askerName: string;
  designation: string;
  items: Assignment[];
  /** How many are still on you. The red number on the row. */
  waiting: number;
  /** Newest activity in the thread, for ordering. */
  lastAt: string;
}

export function useQuestions() {
  const q = useQuery({
    queryKey: keys.assignments,
    /* false, not true: the thread shows what you already answered as well as
       what you have not. Filtering happens here, so one request serves both. */
    queryFn: () => api.assignments(false),
    /* The board asks for 30 seconds. A question arriving late is a person
       waiting on you, and nothing here is expensive. */
    refetchInterval: 30_000,
  });

  const threads = useMemo(() => {
    const byAsker = new Map<string, Thread>();
    for (const a of q.data?.assignments ?? []) {
      const asker = a.asker;
      /* An assignment with no asker is one whose account is gone. It still has
         to be answerable, so it gets its own thread rather than being hidden. */
      const id = asker?.id ?? "unknown";
      const t = byAsker.get(id) ?? {
        askerId: id,
        askerName: asker?.fullName ?? "Someone who has left",
        designation: asker?.designation ?? "",
        items: [],
        waiting: 0,
        lastAt: a.offeredAt,
      };
      t.items.push(a);
      if (isOpen(a)) t.waiting += 1;
      const at = a.answeredAt ?? a.acceptedAt ?? a.offeredAt;
      if (at > t.lastAt) t.lastAt = at;
      byAsker.set(id, t);
    }
    for (const t of byAsker.values()) {
      t.items.sort((x, y) => x.offeredAt.localeCompare(y.offeredAt));
    }
    /* Anyone waiting on you first, then by how recent. */
    return [...byAsker.values()].sort(
      (a, b) => Number(b.waiting > 0) - Number(a.waiting > 0) || b.lastAt.localeCompare(a.lastAt),
    );
  }, [q.data]);

  return { ...q, threads, waiting: threads.reduce((n, t) => n + t.waiting, 0) };
}

export function useAnswerActions() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: keys.assignments });

  const accept = useMutation({ mutationFn: (id: string) => api.accept(id), onSuccess: done });
  const decline = useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => api.decline(id, note),
    onSuccess: done,
  });
  const answer = useMutation({
    mutationFn: ({ id, body, usedAi }: { id: string; body: string; usedAi?: string }) =>
      api.answer(id, body, usedAi),
    onSuccess: done,
  });

  return { accept, decline, answer };
}

/**
 * The draft.
 *
 * POST /assignments/:id/assist answers 202 with a streamUrl; the text comes
 * back as SSE `delta` events and a final `done` carrying the model id. That id
 * is then passed to /answer as `usedAi`, which is what makes the sent message
 * read "with Claude Sonnet 5.5" — the client does not invent the attribution.
 *
 * Nothing is ever sent from here. The draft lands in the composer and the send
 * button stays the person's.
 */
export function useDraft(onText: (text: string) => void) {
  const [state, setState] = useState<"idle" | "drafting">("idle");
  const [model, setModel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const start = useCallback(
    async (assignmentId: string, choice: ModelChoice) => {
      if (abort.current) return;
      const ctl = new AbortController();
      abort.current = ctl;
      setState("drafting");
      setError(null);
      setModel(null);
      let text = "";
      try {
        const { streamUrl } = await api.assist(assignmentId, choice);
        await readStream(
          streamUrl,
          (event, data) => {
            if (event === "delta" && typeof data.text === "string") {
              text += data.text;
              onText(text);
            } else if (event === "done") {
              /* The model id is not at the top of `done`. The event is
                 { type, requestId, status, message, request } (chat.routes.ts),
                 and the id lives on the saved message as `aiModel`, with the
                 request's `assignedModel` as the fallback for a done with no
                 message. Reading `data.aiModel` — which is what this first did
                 — left the attribution blank every time.

                 The saved body is also authoritative over the accumulated
                 deltas: a stream that dropped a chunk would otherwise leave a
                 gap in the draft nobody could see. */
              const message = data.message as { body?: string; aiModel?: string } | null;
              const request = data.request as { assignedModel?: string | null } | undefined;
              const id = message?.aiModel ?? request?.assignedModel ?? null;
              if (id) setModel(id);
              if (message?.body) onText(message.body);
            } else if (event === "error") {
              setError(typeof data.message === "string" ? data.message : "The draft failed.");
            }
          },
          ctl.signal,
        );
      } catch (e) {
        /* An aborted draft is a choice, not a failure. */
        if (!ctl.signal.aborted) {
          setError(e instanceof Error ? e.message : "The draft could not be written.");
        }
      } finally {
        abort.current = null;
        setState("idle");
      }
    },
    [onText],
  );

  const stop = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setState("idle");
  }, []);

  return { state, model, error, start, stop, clearModel: () => setModel(null) };
}
