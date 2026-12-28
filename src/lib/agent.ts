import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type RoutingStatus } from "./api";
import { keys } from "./query";

/* Workflow 9 — the Central Agent's desk.
 *
 * Workflow 8 is one lead's queue; this is the whole pipeline, for whoever
 * runs it. Gated on me.pages.agent: without it GET /agent/requests is a flat
 * 403 ("You do not have access to this"), measured as Priya and as Neha.
 *
 *   GET  /agent/requests              { stats, items, engines }
 *        ?status=                     open | with_lead | unassigned |
 *                                     replied | cancelled | awaiting_approval.
 *                                     There is no "all" — you leave it off.
 *                                     Anything else is a 400.
 *        ?q=                          free text over the question
 *   GET  /agent/requests/:id          the same shape as /routed/:id
 *   POST /agent/requests/:id/assign   { employeId, note? } — overrides the
 *                                     routing. decidedBy flips AGENT -> PERSON
 *                                     and the timeline keeps the note.
 *   POST /agent/requests/:id/reply    { body } — the Agent's own reply
 *   POST /agent/requests/:id/draft    { provider } -> { draft }
 *
 * canAssign and canAgentReply are the server's word on whether this request
 * can still be touched; both go false once it is replied or cancelled.
 * ------------------------------------------------------------------ */

/** The chips, and what each sends. `undefined` means "send nothing". */
export const FILTERS = [
  { label: "All", status: undefined },
  { label: "Open", status: "open" },
  { label: "With a lead", status: "with_lead" },
  { label: "Approval", status: "awaiting_approval" },
  { label: "Replied", status: "replied" },
] as const;

export function useAgentDashboard(status: string | undefined, q: string) {
  const term = q.trim();
  const query = { ...(status ? { status } : {}), ...(term ? { q: term } : {}) };
  return useQuery({
    queryKey: keys.agent(query),
    queryFn: () => api.agentDashboard(query),
    /* Requests arrive while you are looking at the board. Thirty seconds is
       the same cadence the rest of the app uses for other people's work. */
    refetchInterval: 30_000,
  });
}

export function useAgentRequest(id: string) {
  return useQuery({
    queryKey: keys.agentRequest(id),
    queryFn: () => api.agentRequest(id),
    enabled: !!id,
  });
}

export function useAgentActions(id: string) {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["agent"] });
    void qc.invalidateQueries({ queryKey: keys.routed });
  };

  const assign = useMutation({
    mutationFn: ({ employeId, note }: { employeId: string; note?: string }) =>
      api.agentAssign(id, employeId, note),
    onSuccess: done,
  });
  const reply = useMutation({ mutationFn: (body: string) => api.agentReply(id, body), onSuccess: done });
  const draft = useMutation({
    mutationFn: (provider: "CLAUDE" | "OPENAI") => api.agentDraft(id, provider),
  });

  return { assign, reply, draft };
}

/** Plain English for a routingStatus, for a pill or a row. */
export function routingLabel(s: RoutingStatus): string {
  switch (s) {
    case "TRIAGE":
      return "Agent choosing";
    case "WITH_LEAD":
      return "With a lead";
    case "UNASSIGNED":
      return "Needs assigning";
    case "AWAITING_APPROVAL":
      return "Awaiting approval";
    case "REPLIED":
      return "Replied";
    case "REJECTED":
      return "Rejected";
    default:
      return "Withdrawn";
  }
}

export const routingTone = (s: RoutingStatus): "ok" | "warn" | "default" =>
  s === "REPLIED" ? "ok" : s === "CANCELLED" || s === "REJECTED" ? "default" : "warn";
