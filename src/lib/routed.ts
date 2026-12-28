import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type RoutedItem } from "./api";
import { keys } from "./query";

/* Workflow 8 — a request the Central Agent routed to you.
 *
 * Not a colleague's @ question (that is workflow 7). The Agent read this
 * request, decided which department owns it, and handed it to that
 * department's lead. Your reply goes into the asker's own chat.
 *
 * Measured against the live API, not assumed:
 *
 *   GET  /routed?open=true    only WITH_LEAD
 *   GET  /routed?open=false   WITH_LEAD *and* REPLIED — the lot you can see,
 *                             not "the closed ones". One request serves both
 *                             lists, so the chips filter in the client.
 *   GET  /routed/:id          item, messages, timeline, canReply/canAssign,
 *                             and drafters — live: ['CLAUDE','OPENAI'].
 *   POST /routed/:id/draft    { provider } -> { draft }. Plain JSON, not SSE:
 *                             unlike /assignments/:id/assist this one answers
 *                             with the finished text.
 *   POST /routed/:id/forward  { employeId, note? } -> { forwardedTo: name }.
 *                             Afterwards the request 404s for you — it is
 *                             somebody else's now.
 *   POST /routed/:id/reply    { body } -> { message }. Empty body 400s
 *                             ("Write a reply."). It does NOT close anything:
 *                             the thread stays WITH_LEAD so you can follow up.
 *   POST /routed/:id/close    {} -> { closed: true }. This is what moves it to
 *                             REPLIED / COMPLETED and drops it off the queue.
 *
 * Every action 409s once it is closed, so the buttons go away rather than
 * failing on tap.
 *
 * One honest caveat, unchanged since the board was drawn: with no AI service
 * configured the Central Agent answers requests itself and nothing ever
 * reaches WITH_LEAD, so on this machine the queue is empty until a row is
 * seeded (Vega_rey/scripts/dev/routed-fixture.ts).
 * ------------------------------------------------------------------ */

/** Still on you: the Agent handed it over and nobody has closed it. */
export const isWithYou = (i: RoutedItem) => i.routingStatus === "WITH_LEAD";

export function useRouted() {
  const q = useQuery({
    queryKey: keys.routed,
    /* false, not true: the screen wants Replied as well, and open=false is a
       superset of open=true. Two chips, one request. */
    queryFn: () => api.routed(false),
    refetchInterval: 30_000,
  });
  const items = q.data?.items ?? [];
  return { ...q, items, waiting: items.filter(isWithYou).length };
}

export function useRoutedDetail(id: string) {
  return useQuery({
    queryKey: keys.routedRequest(id),
    queryFn: () => api.routedRequest(id),
    enabled: !!id,
  });
}

export function useRoutedActions(id: string) {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: keys.routed });
    void qc.invalidateQueries({ queryKey: keys.routedRequest(id) });
    /* The reply lands in the asker's conversation, and the close finishes the
       request — both of which the dashboard and the request list show. */
    void qc.invalidateQueries({ queryKey: ["requests"] });
  };

  const reply = useMutation({ mutationFn: (body: string) => api.routedReply(id, body), onSuccess: done });
  const close = useMutation({ mutationFn: () => api.routedClose(id), onSuccess: done });
  const forward = useMutation({
    mutationFn: ({ employeId, note }: { employeId: string; note?: string }) =>
      api.routedForward(id, employeId, note),
    onSuccess: done,
  });
  const draft = useMutation({
    mutationFn: (provider: "CLAUDE" | "OPENAI") => api.routedDraft(id, provider),
  });

  return { reply, close, forward, draft };
}

/**
 * Who you can forward to.
 *
 * GET /agent/people with no q returns only heads and leaders — which is the
 * board's "leads are listed first", done by the server. With a q it searches
 * every active person by name or login, so it widens as you type rather than
 * starting wide.
 */
export function usePeopleSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: keys.agentPeople(term),
    queryFn: () => api.agentPeople(term || undefined),
    /* Typing a letter at a time should not fire a request a letter at a time. */
    staleTime: 60_000,
  });
}
