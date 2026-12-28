import * as Notifications from "expo-notifications";
import { getFlag, setFlag } from "./storage";

/* Permission.
 *
 * The board's rule: "asked in context, after the first request — never on
 * launch". That is not decoration. iOS gives an app exactly one chance at the
 * system dialog; once someone taps Don't Allow, the only way back is the
 * Settings app, which almost nobody does. Asking on launch spends that one
 * chance on a person who has not yet seen anything worth being notified
 * about.
 *
 * So the ask is gated on having sent a request: by then there is a real
 * answer in flight and "we will tell you when it lands" means something.
 *
 * Two flags, deliberately separate:
 *   SENT  — this person has asked Vega Rey something at least once.
 *   ASKED — we have shown our own explainer, whatever they chose.
 * The second is ours, not the system's, so declining costs nothing: Not now
 * never reaches the OS dialog and the chance is still there later. */
const SENT = "vega.sent.first";
const ASKED = "vega.asked.notifications";

export const markRequestSent = () => setFlag(SENT, true);

/** Our explainer goes up only when all three are true. */
export async function shouldExplainNotifications(): Promise<boolean> {
  if (!getFlag(SENT)) return false;
  if (getFlag(ASKED)) return false;
  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync();
    return status === "undetermined" && canAskAgain;
  } catch {
    return false;
  }
}

/** Yes — now, and only now, does the OS dialog appear. */
export async function askNotifications(): Promise<boolean> {
  setFlag(ASKED, true);
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    return status === "granted";
  } catch {
    return false;
  }
}

/** Not now. Remembered by us; the system is never told, so this is reversible. */
export const declineNotifications = () => setFlag(ASKED, true);

/** Dev only: put both flags back so the explainer can be seen again.
 *  Does not touch the OS permission — once that is granted or denied, only
 *  the Settings app can change it. */
export function resetNotificationPrompt() {
  setFlag(SENT, false);
  setFlag(ASKED, false);
}

/* ------------------------------------------------------------------ *
 * "Your request finished"
 *
 * The board's step 4 is a push carrying the latency and the token count, so
 * you can judge the answer without opening it. The server does not send one.
 * Its outbox (notifications/outbox-worker.ts) has text for request.assigned,
 * .routed, .accepted, .declined, .withdrawn, .answered and .failed — all of
 * them about a *person* taking or answering your question — and nothing for
 * request.completed, which is the transition an AI answer actually makes. No
 * payload anywhere carries latency or tokens either.
 *
 * So this is a local notification: the app watched its own request finish and
 * is telling you itself. It only fires while the app is running, which is the
 * honest limit of doing it client-side. A real push needs a text() case for
 * request.completed in the backend plus responseMs and tokensTotal in the
 * payload — worth doing, but it is a backend change, not this one.
 * ------------------------------------------------------------------ */
export async function notifyRequestDone(title: string, body: string): Promise<void> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") return;
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch {
    // A notification that cannot be shown is not worth an error to the user.
  }
}
