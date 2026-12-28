import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type EvalCase } from "./api";
import { keys } from "./query";

/* Workflow 11 — Vega Control.
 *
 * Which models answer, what the assistant may know, and whether its answers
 * still pass the tests you wrote. Leaders only: every one of these 403s
 * without me.pages.vegaControl — measured as Priya.
 *
 *   GET  /vega/settings        strongModel, smallModel, an `effective` pair
 *                              and the model list. Live both are null and
 *                              resolve to claude-sonnet-5-5 / claude-haiku-5-5,
 *                              which is why "Server default" has to be a
 *                              selectable option and not a blank.
 *   PUT  /vega/settings        { strongModel, smallModel }. Two refusals,
 *                              both of which the screen has to carry:
 *                                400 MODEL_UNKNOWN — not on the list
 *                                409 — "Run the evals on <model> first: Vega
 *                                Rey switches to a model only after every
 *                                eval passed on it in the last 7 days."
 *                              The board does not mention that gate. It is
 *                              the single most important thing on the screen,
 *                              so the picker says it before you tap Save and
 *                              offers the run.
 *   GET/POST /vega/knowledge   documents; POST needs a few sentences, not a
 *                              line ("Paste at least a few sentences.")
 *   PATCH /vega/knowledge/:id  { status: APPROVED | RETIRED }
 *   GET/POST /vega/evals/cases question, expect (ANSWER | REFUSE |
 *                              DONT_KNOW), mustInclude, mustNotInclude
 *   GET/POST /vega/evals/runs  a run against a named model, with per-case
 *                              pass, why and the model's actual reply
 *   GET  /vega/traces          what actually happened, per answer
 * ------------------------------------------------------------------ */

export function useVegaSettings() {
  return useQuery({ queryKey: keys.vegaSettings, queryFn: () => api.settings() });
}

export function useSaveModels() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { strongModel: string | null; smallModel: string | null }) =>
      api.saveSettings(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.vegaSettings }),
  });
}

export function useDocs() {
  return useQuery({ queryKey: keys.vegaDocs, queryFn: () => api.docs() });
}

export function useDocActions() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: keys.vegaDocs });
  const add = useMutation({
    mutationFn: (body: { title: string; text: string; audience: "EVERYONE" | "LEADERS" }) =>
      api.addDoc(body),
    onSuccess: done,
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "RETIRED" }) =>
      api.setDocStatus(id, status),
    onSuccess: done,
  });
  return { add, setStatus };
}

export function useEvals() {
  const cases = useQuery({ queryKey: keys.evalCases, queryFn: () => api.evalCases() });
  const runs = useQuery({ queryKey: keys.evalRuns, queryFn: () => api.evalRuns() });
  return { cases, runs };
}

export function useEvalActions() {
  const qc = useQueryClient();
  const addCase = useMutation({
    mutationFn: (body: {
      question: string;
      expect: EvalCase["expect"];
      mustInclude: string[];
      mustNotInclude: string[];
    }) => api.addEvalCase(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.evalCases }),
  });
  const run = useMutation({
    mutationFn: (model: string) => api.runEval(model),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.evalRuns });
      /* A passing run is what unlocks that model in the picker, so the
         settings screen is stale the moment a run finishes. */
      void qc.invalidateQueries({ queryKey: keys.vegaSettings });
    },
  });
  return { addCase, run };
}

export function useTraces() {
  return useQuery({ queryKey: keys.traces, queryFn: () => api.traces() });
}

/** The list sends a short trace — no per-layer steps. The whole breakdown
 *  only exists on GET /vega/traces/:id, so the sheet fetches it when a row
 *  is opened and shows the list row in the meantime. */
export function useTrace(id: string | null) {
  return useQuery({
    queryKey: keys.trace(id ?? "none"),
    queryFn: () => api.trace(id!),
    enabled: id !== null,
  });
}

/** What a case demands, in words rather than an enum. */
export const expectLabel = (e: EvalCase["expect"]) =>
  e === "ANSWER" ? "Must answer" : e === "REFUSE" ? "Must refuse" : "Must say it doesn’t know";

export const expectTone = (e: EvalCase["expect"]): "ok" | "warn" | "default" =>
  e === "ANSWER" ? "ok" : e === "REFUSE" ? "warn" : "default";
