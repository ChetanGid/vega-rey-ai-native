import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type LedgerEntry, type Wallet } from "./api";
import { keys } from "./query";

/* Workflow 10 — department token wallets.
 *
 * Not /wallet, which is one person's payout balance in rupees. These are the
 * token wallets Vega Rey spends from when it answers: one per department,
 * forty-seven of them on this workspace.
 *
 *   GET   /tokens/wallets               every wallet you may see, in one call.
 *                                       Each already carries balance, held,
 *                                       used30d, requests30d, lowBalanceAlert,
 *                                       status, mine and canGrant — so the
 *                                       list needs no second request and the
 *                                       Grant button is hidden on canGrant
 *                                       alone. Measured: Founder 47 wallets,
 *                                       47 grantable; Priya 1, none grantable.
 *   GET   /tokens/wallets/:dept/ledger  { walletId, balance, status, entries }
 *   POST  /tokens/wallets/:dept/grant   { tokens, note? } -> 201 { balance }.
 *                                       tokens must be >= 1; the note caps at
 *                                       300 characters.
 *   PATCH /tokens/wallets/:dept         { lowBalanceAlert?, status? }
 *
 * The three-step dance is why `held` has its own tile: answering a request
 * writes HOLD, then RELEASE, then the real DEBIT, so a balance can look
 * untouched while tokens are in flight.
 * ------------------------------------------------------------------ */

/** Below its own alert line. Per wallet, not a global threshold. */
export const isLow = (w: Wallet) => w.balance < w.lowBalanceAlert;

export function useWallets() {
  const q = useQuery({ queryKey: keys.tokenWallets, queryFn: () => api.wallets() });
  const wallets = q.data?.wallets ?? [];
  return {
    ...q,
    wallets,
    mine: wallets.filter((w) => w.mine),
    others: wallets.filter((w) => !w.mine),
  };
}

export function useLedger(departmentId: string) {
  return useQuery({
    queryKey: keys.ledger(departmentId),
    queryFn: () => api.ledger(departmentId),
    enabled: !!departmentId,
  });
}

export function useWalletActions(departmentId: string) {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: keys.tokenWallets });
    void qc.invalidateQueries({ queryKey: keys.ledger(departmentId) });
  };

  const grant = useMutation({
    mutationFn: ({ tokens, note }: { tokens: number; note?: string }) =>
      api.grant(departmentId, tokens, note),
    onSuccess: done,
  });
  const update = useMutation({
    mutationFn: (body: { status?: "ACTIVE" | "FROZEN"; lowBalanceAlert?: number }) =>
      api.updateWallet(departmentId, body),
    onSuccess: done,
  });

  return { grant, update };
}

/** What each ledger line says, in the words the web uses. */
export function entryLabel(e: LedgerEntry): string {
  switch (e.entryType) {
    case "GRANT":
      return e.note || "Tokens granted";
    case "HOLD":
      return "Held while the AI answers";
    case "RELEASE":
      return "Hold released";
    case "DEBIT":
      return "Tokens the AI used";
    default:
      return "Correction";
  }
}

/** Green for in, oxblood for out, grey for a hold — which is neither. */
export const entryTone = (e: LedgerEntry): "in" | "out" | "held" =>
  e.entryType === "HOLD" ? "held" : e.tokens >= 0 ? "in" : "out";

export const fmtTokens = (n: number) => n.toLocaleString("en-IN");

/** Signed, with the sign always written out: +2,000 reads differently from 2,000. */
export const fmtSigned = (n: number) => `${n > 0 ? "+" : n < 0 ? "\u2212" : ""}${fmtTokens(Math.abs(n))}`;
