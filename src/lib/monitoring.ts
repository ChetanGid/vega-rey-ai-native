import type { EngineId, Money } from "./api";

/* Labels and roles for the six engines.
 *
 * Copied from the web's Classification.tsx rather than reworded, because
 * these names appear in the AI service's own logs and in what people say to
 * each other. Two names for one engine is a support problem. */
export const ENGINE_LABEL: Record<EngineId, string> = {
  VEGA: "VEGA · orchestration",
  SHELIAK: "Sheliak · finance",
  DELTA: "Delta Lyrae · forecasting",
  EPSILON: "Epsilon Lyrae · execution",
  ZETA: "Zeta Lyrae · connectors",
  SULAFAT: "Sulafat · content",
};

export const ENGINE_ROLE: Record<EngineId, string> = {
  VEGA: "Plans, reasons, combines the result",
  SHELIAK: "Checks each result and its spend",
  DELTA: "Forecasts and risk",
  EPSILON: "No model: builds every job prompt and runs the workflow",
  ZETA: "Not built yet: no connectors",
  SULAFAT: "Content drafts",
};

/** Epsilon is code and Zeta has no connectors. Their rows show dashes, not
 *  zeros — a zero claims the engine ran and did nothing, which is false. */
export const NO_MODEL = new Set<EngineId>(["EPSILON", "ZETA"]);

export const INTENT_LABEL: Record<string, string> = {
  ACTION: "Action",
  QUESTION: "Question",
  SMALL_TALK: "Small talk",
  UNKNOWN: "Not sure",
};

/** "INR 50,000" — in the currency's own grouping, so lakhs for INR. */
export const money = (amount: number, currency: string) =>
  `${currency} ${Math.round(amount).toLocaleString(currency === "INR" ? "en-IN" : "en-US")}`;

/** Amounts in different currencies are listed side by side, never summed.
 *  Adding rupees to dollars produces a number that means nothing. */
export const moneyMap = (m: Money) => {
  const parts = Object.entries(m).filter(([, v]) => v > 0);
  return parts.length ? parts.map(([c, v]) => money(v, c)).join(" · ") : "—";
};

export const seconds = (s: number | null) => {
  if (s === null) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86_400) return `${(s / 3600).toFixed(1)}h`;
  return `${(s / 86_400).toFixed(1)}d`;
};

export const ms = (n: number | null) => (n == null ? "—" : n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(1)} s`);

export const usd = (c: number | null) => (c == null ? "—" : c > 0 && c < 0.01 ? "<$0.01" : `$${c.toFixed(2)}`);

export const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);

/** Uptime, as the service reports it. */
export const uptime = (s: number) => {
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86_400)}d ${Math.round((s % 86_400) / 3600)}h`;
};
