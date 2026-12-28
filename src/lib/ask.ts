import * as Localization from "expo-localization";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, newKey, type ModelChoice, type SendBody } from "./api";
import { markRequestSent } from "./notify";
import { storage } from "./storage";

/* Workflow 1 — ask a question and get an answer.
 *
 * The composer, the instant log row, the undo and the priced record all hang
 * off one send. This file is the part that is not pixels. */

/**
 * Roughly how many tokens the question is, for the line above the Send button.
 *
 * Four characters to the token: a rule of thumb, not a tokenizer, which is why
 * the UI says "about". The honest alternative — asking the server — does not
 * exist: there is no estimate endpoint (POST /models/estimate, /requests/
 * estimate and /conversations/estimate are all 404).
 *
 * Note what this deliberately does NOT do: price it. Per-model prices live in
 * the ai_models table and no endpoint returns them, so any figure here would
 * be a number this app made up, drifting away from the one on the bill. The
 * real cost arrives with the answer, computed by the server from that table,
 * and is shown on the request record. An estimate of the size is useful; an
 * invented price is worse than none.
 */
export const estimateTokens = (text: string) => {
  const n = text.trim().length;
  return n === 0 ? 0 : Math.max(1, Math.round(n / 4));
};

/* ------------------------------------------------------------------ *
 * requestId -> conversationId
 *
 * GET /requests/:id does not carry a conversation id (requests.service.ts
 * `get` returns request, timeline, assignments, usage, messages, trace - and
 * no conversation), so a request record cannot link to its thread on its own.
 *
 * But this app created the conversation itself a moment earlier, so it knows.
 * Writing the pair down locally lets "Open chat" work for anything sent from
 * this phone, and the button simply does not appear for anything else.
 *
 * One key holding a map, not a key per request, for two reasons that are both
 * about not leaving things behind. A key per request grew without limit - every
 * question ever asked left a row on the device for good - and there was no
 * single thing to delete, so signing out left the previous person's request
 * and conversation ids readable to whoever signed in next. This is capped, and
 * forgetConversations() removes the lot in one call.
 *
 * It is ordinary app storage, not the keychain: ids only, no message text, no
 * token. Nothing here identifies a person or repeats what they wrote.
 * ------------------------------------------------------------------ */
const CONV_KEY = "vega.conversations";
/** Enough for the recent history anyone scrolls back through. */
const CONV_LIMIT = 50;

type ConvMap = Record<string, string>;

const readConvMap = (): ConvMap => {
  try {
    const raw = storage.get(CONV_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as ConvMap) : {};
  } catch {
    return {};
  }
};

export function rememberConversation(requestId: string, conversationId: string) {
  const map = readConvMap();
  delete map[requestId];
  map[requestId] = conversationId;
  // String keys keep insertion order, so the oldest entries are the first ones.
  const ids = Object.keys(map);
  for (const id of ids.slice(0, Math.max(0, ids.length - CONV_LIMIT))) delete map[id];
  storage.set(CONV_KEY, JSON.stringify(map));
}

export const conversationFor = (requestId: string): string | null => readConvMap()[requestId] ?? null;

/** Called on sign-out. Nothing of one person's session is left for the next. */
export const forgetConversations = () => storage.remove(CONV_KEY);

/** What a send gives back, and what the Requests screen needs to show it. */
export interface Sent {
  requestId: string;
  conversationId: string;
  ref: string;
  question: string;
  sentAt: number;
  /** Never set on a question; present so the union below discriminates. */
  draft?: never;
}

/* A question sent to a person is not a question.
 *
 * With mentionEmployeId the server writes a task for them and answers with
 * a taskDraft instead of a request — there is no VR- reference and nothing
 * to show in the request log, so the two results cannot share a shape. The
 * sheet routes a draft to the chat it was written in; the caller's onSent
 * only ever sees a real question. */
export interface Drafted {
  draft: true;
  conversationId: string;
  question: string;
  sentAt: number;
}

export interface AskVars {
  body: string;
  modelChoice: ModelChoice;
  modelId?: string;
  mentionEmployeId?: string;
}

/**
 * Create a conversation, then send into it.
 *
 * Two calls, not one: there is no endpoint that takes a question on its own.
 * POST /conversations returns 201 with the conversation, POST /conversations/
 * :id/messages returns 202 with the request already created — id, ref and
 * status PENDING — before any model is called. That second response is what
 * makes the instant log row honest rather than optimistic: the row exists
 * server-side by the time it is drawn.
 */
export function useAsk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: AskVars): Promise<Sent | Drafted> => {
      const body = v.body.trim();
      const { conversation } = await api.newConversation(v.modelChoice, v.modelId);
      const payload: SendBody = {
        body,
        modelChoice: v.modelChoice,
        ...(v.modelId ? { modelId: v.modelId } : {}),
        ...(v.mentionEmployeId ? { mentionEmployeId: v.mentionEmployeId } : {}),
        idempotencyKey: newKey(),
        timeZone: Localization.getCalendars()[0]?.timeZone ?? undefined,
      };
      const res = await api.send(conversation.id, payload);
      /* A task draft is the expected answer when somebody was @-mentioned,
         not a failure — this used to throw, which is what made the sheet's
         own "type @ to send it to a person" advice a dead end. */
      if ("taskDraft" in res) return { draft: true, conversationId: conversation.id, question: body, sentAt: Date.now() };
      // A picture cannot come back from a plain question, and carries no
      // request, so there would be nothing to log.
      if (!("request" in res)) throw new Error("That turned into something other than a question. Open the chat to see it.");
      rememberConversation(res.request.id, conversation.id);
      markRequestSent();
      return {
        requestId: res.request.id,
        conversationId: conversation.id,
        ref: res.request.ref,
        question: body,
        sentAt: Date.now(),
      };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["requests"] });
      void qc.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}
