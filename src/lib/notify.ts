import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import { router, useRootNavigationState } from "expo-router";
import { hrefFor } from "./notifications";
import { getFlag, setFlag } from "./storage";

/* Shown, not just filed.
 *
 * Without a handler expo-notifications files a notification and shows
 * nothing while the app is in the foreground. Every notification this app
 * raises is local and fires *only* while it is running (see
 * notifyRequestDone), so with no handler the one case on iOS was a banner
 * that never appeared at all. Sound stays off: the bar on screen has already
 * said the same thing, and this is a courtesy, not an alarm. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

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
export async function notifyRequestDone(title: string, body: string, link: string): Promise<void> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") return;
    await Notifications.scheduleNotificationAsync({
      /* The link rides along in `data` so the tap has somewhere to go. It is
         written in the server's own link vocabulary rather than as a route of
         this app, so useNotificationTaps can put it through the same hrefFor
         as the bell and there is one translation table, not two. */
      content: { title, body, data: { link } },
      trigger: null,
    });
  } catch {
    // A notification that cannot be shown is not worth an error to the user.
  }
}

/* ------------------------------------------------------------------ *
 * Tapping the banner.
 *
 * The body of the one notification this app raises says "Tap to read it."
 * and, until this existed, tapping it did nothing: the app came to the front
 * on whatever screen it was left on. The website does not have that bug —
 * its toast marks the row read and opens the link — and a promise written
 * into the notification text is the worst kind to break.
 *
 * useLastNotificationResponse is used rather than a bare listener because it
 * also answers with the notification that *launched* the app, which a
 * listener added on mount has already missed. That is the cold-start tap,
 * and it is the common one: the banner is usually read with the app in the
 * background.
 *
 * Two guards, both needed:
 *   - the hook keeps answering with the same response on every later render,
 *     so the id is remembered and acted on once. Without it, every refresh
 *     of the screen underneath would push the same route again.
 *   - on a cold start the root navigator is not mounted for the first frame,
 *     and a push into nothing is dropped silently. So it waits for a key.
 * ------------------------------------------------------------------ */
export function useNotificationTaps() {
  const response = Notifications.useLastNotificationResponse();
  const ready = !!useRootNavigationState()?.key;
  const done = useRef<string | null>(null);

  useEffect(() => {
    if (!response || !ready) return;
    // A button on the notification, not the notification itself.
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

    const { identifier, content } = response.notification.request;
    if (done.current === identifier) return;

    const link = (content.data as { link?: unknown } | null)?.link;
    if (typeof link !== "string") return;

    const href = hrefFor(link);
    /* Nowhere to go is still handled: the tap is marked done so a link this
       app has no screen for is not retried on every render. */
    done.current = identifier;
    if (href) router.push(href);
  }, [response, ready]);
}
