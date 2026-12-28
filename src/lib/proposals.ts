import { useCallback } from "react";
import * as LocalAuthentication from "expo-local-authentication";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, type Proposal } from "./api";
import { keys } from "./query";

/* Workflow 3 — approve a proposal.
 *
 * Everything here was checked against the running API rather than the board,
 * and three of the board's claims did not survive that:
 *
 *  1. Approving does not move money. POST /proposals/:id/approve takes the
 *     proposal from SUBMITTED or NEGOTIATING to PENDING_VERIFICATION and
 *     notifies the accounts team. The wallet is credited later, by
 *     POST /proposals/:id/verify, which is the call that returns a
 *     walletBalance. The sheet says so, because "committed" would be a lie
 *     told at the exact moment someone is deciding to trust it.
 *
 *  2. It is not idempotent. A second approve returns 409
 *     PROPOSAL_STATE_INVALID, not a repeat of the first answer. The outcome
 *     is the same — you cannot approve twice — but the client has to treat
 *     that 409 as "already decided" and re-read, not as a failure.
 *
 *  3. There is no expiry and no payment term on a proposal. The board's
 *     "Expires 26 Dec · 2 days left" and "Payment 30 days" have no fields
 *     behind them, so the screen shows what does exist: timeline, project
 *     and position.
 */

/* Workflow 14 — raising one, and haggling over it.
 *
 * Measured against the running API; four more of the board's claims did not
 * survive:
 *
 *  4. "Masked everywhere after you save it" is not true of this build. Both
 *     GET /proposals and GET /proposals/:id return the account number, the
 *     UPI id and the PAN in full to everyone allowed to see the proposal.
 *     The screens show the last four and drop the rest, but that is this
 *     app choosing not to draw them — it is not the server withholding them.
 *
 *  5. The board draws four states. There are five: PENDING_VERIFICATION
 *     sits between approval and payment, and it is where the money actually
 *     waits.
 *
 *  6. Only the proposer can accept an offer, and only while the founder's
 *     offer is the last one on the record. A founder who tries gets 403; a
 *     proposer who has just countered gets 409 "There is no pending Founder
 *     offer to accept." The founder's way to end a negotiation is /approve.
 *
 *  7. approvedBy and verifiedBy come back as null — only the ids are sent —
 *     so "approved by" and "verified by" cannot be shown as names.
 *
 * Who may raise one: isFounder, isLeader, or a designation containing cto,
 * ceo, minister, co-minister, freelancer, founder or head. Ticking
 * "as a freelancer" bypasses that check entirely, which is why the sheet
 * offers it to everyone and says what it means.
 */

/** What the proposal is worth right now: the agreed figure if there is one. */
export const amountOf = (p: Proposal) => p.approvedBudget ?? p.currentOfferBudget ?? p.budget;

/** The offer on the table, which is the last one written, whoever wrote it. */
export const lastOffer = (p: Proposal) => p.negotiations[p.negotiations.length - 1] ?? null;

/**
 * Whether "Accept" would work, as opposed to merely being permitted.
 * `canProposerCounter` stays true for the whole negotiation, including the
 * moment just after this person countered — when accepting is a 409.
 */
export const canAcceptOffer = (p: Proposal, canCounter: boolean | undefined) =>
  !!canCounter && lastOffer(p)?.side === "FOUNDER";

/** True once the asking price and the figure on the table have parted ways. */
export const wasNegotiated = (p: Proposal) => amountOf(p) !== p.budget;

/**
 * The API returns the account number in full to anyone allowed to see the
 * proposal. A phone is read over shoulders and photographed, so the screen
 * shows the last four and nothing else. The tax id and UPI are not rendered
 * at all — they are in the payload, and that is the server's business.
 */
export const maskAccount = (n: string) => (n.length <= 4 ? n : `•••• ${n.slice(-4)}`);

/** 409 from the review endpoints: somebody got there first. */
export const isAlreadyDecided = (e: unknown) =>
  e instanceof ApiError && (e.status === 409 || e.code === "PROPOSAL_STATE_INVALID");

/**
 * A local check, and only that.
 *
 * The board asks for "a fresh biometric assertion" before committing budget.
 * The server does not require one — POST /approve is gated on `isFounder` and
 * the session token alone — so this cannot be described as a security control
 * against a stolen token. What it does buy is real: a phone already unlocked
 * and left on a desk cannot approve a proposal by being picked up.
 *
 * Where there is no sensor or nothing enrolled (every simulator, and the web
 * build), it passes rather than locking the founder out of their own app.
 */
export async function confirmPresence(promptMessage: string): Promise<boolean> {
  try {
    const [hasHardware, enrolled] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    if (!hasHardware || !enrolled) return true;
    const r = await LocalAuthentication.authenticateAsync({ promptMessage, fallbackLabel: "Use passcode" });
    return r.success;
  } catch {
    // A sensor that throws is not a reason to block the decision; the server
    // is still the thing deciding whether this person may approve.
    return true;
  }
}

export function useProposal(id: string) {
  return useQuery({
    queryKey: keys.proposal(id),
    queryFn: () => api.proposal(id),
    enabled: !!id,
  });
}

export type Decision =
  | { kind: "approve"; founderNote?: string }
  | { kind: "reject"; note: string }
  /** `approved: false` is the accounts team saying the bank details are wrong;
   *  it sends the proposal to REJECTED and credits nothing. */
  | { kind: "verify"; approved?: boolean; verificationNotes?: string }
  /** Both sides use the same endpoint; the server reads the side from who you are. */
  | { kind: "negotiate"; offeredBudget: number; message: string; timeline?: string; expectedRoi?: string }
  /** The proposer taking the founder's figure. No body, no amount to send. */
  | { kind: "accept" };

export interface Settled {
  proposal: Proposal;
  /** Only the verify call returns one; approving never does. */
  walletBalance: number | null;
}

/**
 * The three decisions a founder can take, as one mutation.
 *
 * They share a cache story — every one of them changes both this proposal and
 * its row in the list — so keeping them together is what stops the three
 * callers each remembering to invalidate two keys.
 */
export function useReviewProposal(id: string) {
  const qc = useQueryClient();

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: keys.proposals });
    void qc.invalidateQueries({ queryKey: keys.proposal(id) });
  }, [qc, id]);

  const mutation = useMutation<Settled, unknown, Decision>({
    mutationFn: async (d) => {
      if (d.kind === "approve") {
        const r = await api.approveProposal(id, d.founderNote ? { founderNote: d.founderNote } : {});
        return { proposal: r.proposal, walletBalance: null };
      }
      if (d.kind === "reject") {
        const r = await api.rejectProposal(id, d.note);
        return { proposal: r.proposal, walletBalance: null };
      }
      if (d.kind === "negotiate") {
        const { kind: _kind, ...body } = d;
        const r = await api.negotiateProposal(id, body);
        return { proposal: r.proposal, walletBalance: null };
      }
      if (d.kind === "accept") {
        const r = await api.acceptProposalOffer(id);
        return { proposal: r.proposal, walletBalance: null };
      }
      const r = await api.verifyProposal(id, {
        approved: d.approved ?? true,
        ...(d.verificationNotes ? { verificationNotes: d.verificationNotes } : {}),
      });
      return { proposal: r.proposal, walletBalance: r.walletBalance };
    },
    // Both outcomes end the same way: whatever the server now thinks is true
    // beats whatever this screen was showing. A 409 especially — that means
    // the row moved under us.
    onSettled: refresh,
  });

  return mutation;
}

/** What the create sheet collects. Flat, because the API is flat. */
export interface NewProposalBody {
  title: string;
  projectName: string;
  relatedWork: string;
  budget: number;
  currency: string;
  expectedRoi: string;
  proposerPosition: string;
  isFreelancer: boolean;
  bankAccountHolder: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfscOrSwift: string;
  timeline?: string;
  deliverables?: string;
  upiId?: string;
  panOrTaxId?: string;
  portfolioUrl?: string;
  /* The papers. base64, no "data:" prefix, and the server caps each at
     7,000,000 characters of it — about 5 MB of file. Both halves of a pair
     go together: a name with no bytes makes hasCv true and leaves the
     reviewer with a row that opens nothing. */
  cvFileName?: string;
  cvData?: string;
  salarySlipFileName?: string;
  salarySlipData?: string;
}

/** What the server will take, in bytes, before base64 inflates it by a third. */
export const MAX_PAPER_BYTES = 5 * 1024 * 1024;

/**
 * Raising one.
 *
 * Separate from useReviewProposal because there is no id yet, and because the
 * failure that matters here is a different one: a 403 saying this person's
 * designation may not raise proposals at all, which no amount of retrying
 * fixes.
 */
export function useCreateProposal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewProposalBody) => api.createProposal(body as unknown as Record<string, unknown>),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.proposals });
    },
  });
}
