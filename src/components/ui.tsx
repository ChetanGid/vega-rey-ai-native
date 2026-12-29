import { createContext, useContext, useEffect, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import { ApiError } from "../lib/api";
import { colors, hairline, radius, space, type as t } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";

/* The primitives the boards are built from. No component kit: the look is
 * hairline rules and flat surfaces, which a Material or Bootstrap-shaped
 * library fights rather than helps. */

/* Is a tab bar sitting under this screen?
 *
 * Android draws the app edge to edge, so the gesture pill or the three
 * button bar covers whatever is at the foot of the screen — on a handset it
 * was over the chat composer, a sheet's Cancel and the sign-in footer. The
 * cure is to add the bottom inset, but only where nothing else already has:
 * the tab bar's own height includes that inset, so a tab screen stops above
 * it and adding more would just open a gap.
 *
 * The tabs navigator does not hand its screens a zeroed inset (checked in
 * BottomTabView: it passes insets to the tab bar and to nothing else), and
 * its height context has no import path out of expo-router's build. So the
 * tabs layout says so itself, and everything below reads it. */
export const UnderTabs = createContext(false);
export const useUnderTabs = () => useContext(UnderTabs);

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const underTabs = useUnderTabs();
  return (
    <SafeAreaView edges={underTabs ? ["top"] : ["top", "bottom"]} style={[s.screen, style]}>
      {children}
    </SafeAreaView>
  );
}

export function LargeTitle({
  title,
  kicker,
  right,
}: {
  title: string;
  kicker?: string;
  /** Sits level with the title's baseline, for one control at most. */
  right?: ReactNode;
}) {
  return (
    <View style={[s.largeTitle, right ? s.largeTitleRow : null]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {kicker ? <Text style={t.label}>{kicker}</Text> : null}
        <Text style={[t.h1, kicker ? { marginTop: space.xs } : null]}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function Section({
  label,
  children,
  /** The one action the section is about — "Add", "Edit". Sits on the label's
   *  line, where the eye already is, rather than below the rows it would act on. */
  right,
}: {
  label?: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <View style={s.section}>
      {label || right ? (
        <View style={s.sectionHead}>
          <Text style={[t.label, { flex: 1 }]}>{label ?? ""}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A list row: a rule above, no card, no shadow. */
export function Row({
  title,
  meta,
  meta2,
  right,
  onPress,
  onLongPress,
  first,
  highlight,
}: {
  title: string;
  meta?: string;
  /** A second meta line, for a row that genuinely carries two groups of
   *  facts — who asked and where they sit, then what answered and when.
   *  Most rows should not have one: an extra line costs every row in the
   *  list, not just the one that needed it. */
  meta2?: string;
  right?: ReactNode;
  onPress?: () => void;
  /** A second, quieter way in: what else can be done with this row. Never the
   *  only way to reach something that matters — a hold is not discoverable. */
  onLongPress?: () => void;
  first?: boolean;
  /** The row something just happened to: a wash and an oxblood rule down the
   *  left. A colour change rather than an animation, so it survives a scroll
   *  off screen and back, and reads the same to anyone who has reduced motion
   *  turned on. */
  highlight?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        s.row,
        first ? null : s.rowRule,
        highlight ? s.rowNew : null,
        pressed && onPress ? s.pressed : null,
      ]}
    >
      <View style={s.rowBody}>
        <Text style={t.h3} numberOfLines={2}>
          {title}
        </Text>
        {meta ? (
          <Text style={[t.small, { marginTop: 2 }]} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
        {meta2 ? (
          <Text style={[t.small, { marginTop: 1 }]} numberOfLines={1}>
            {meta2}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

export function Pill({
  label,
  tone = "default",
  tight,
}: {
  label: string;
  tone?: "default" | "accent" | "ok" | "warn";
  /* t.label tracks its letters apart, which is right for a word and wrong for
     a number: "5%" came out as "5 %", looking like a typo. Numbers set tight. */
  tight?: boolean;
}) {
  /* These two were the only hardcoded colours left in the app, and on a dark
     ground they stayed pale mint and pale sand — two light chips on an ink
     page. They are tokens now, one pair per palette. */
  const bg =
    tone === "accent" ? colors.wash : tone === "ok" ? colors.okWash : tone === "warn" ? colors.warnWash : colors.bg;
  const fg = tone === "accent" ? colors.accent : tone === "ok" ? colors.ok : tone === "warn" ? colors.warn : colors.muted;
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[t.label, { color: fg }, tight ? { letterSpacing: 0 } : null]}>{label}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = "primary",
  loading,
  disabled,
  icon,
  iconOnly,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "quiet";
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  /** Show the glyph alone. `label` still goes to the screen reader and is
   *  what the button is called, so it is never dropped — only hidden. Use it
   *  where the glyph names the thing on its own; never for Cancel, Back or
   *  anything whose meaning lives in its words. */
  iconOnly?: boolean;
}) {
  const off = disabled || loading;
  /* Disabled is a colour, not a transparency.
   *
   * `opacity` flattens the fill and the label together against the page, so
   * a filled button landed at 2.81:1 — under the 3:1 floor for large text,
   * let alone the 4.5:1 for normal. The wash/muted pair is measured like the
   * rest of the palette: 4.77:1 on paper, 6.36:1 on ink.
   *
   * Loading keeps the live colours — the spinner already says it is busy,
   * and dimming it reads as broken rather than working. */
  const inert = !!disabled && !loading;
  const bare = iconOnly && icon;
  const fg = inert ? colors.muted : variant === "primary" ? colors.accentInk : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        s.btn,
        bare ? s.btnBare : null,
        variant === "primary" ? s.btnPrimary : variant === "secondary" ? s.btnSecondary : s.btnQuiet,
        inert && variant === "primary" ? s.btnPrimaryOff : null,
        pressed && !off ? s.pressed : null,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? colors.accentInk : colors.accent} />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          {icon ? (
            <Icon
              name={icon}
              size={bare ? 21 : 18}
              color={fg}
            />
          ) : null}
          {bare ? null : (
          <Text
            style={[
              t.body,
              { fontFamily: "Inter_600SemiBold" },
              { color: fg },
            ]}
          >
            {label}
          </Text>
          )}
        </View>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  ref,
  ...props
}: { label: string; ref?: Ref<ComponentRef<typeof TextInput>> } & TextInputProps) {
  return (
    <View style={{ marginBottom: space.lg }}>
      {label ? <Text style={[t.label, { marginBottom: 6 }]}>{label}</Text> : null}
      <TextInput ref={ref} placeholderTextColor={colors.dim} {...props} style={[s.field, props.style]} />
    </View>
  );
}

/** Empty says what will fill it and, where there is one, offers the action
 *  that does — an empty screen with no way out of it is a dead end. */
export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={s.centre}>
      <Text style={[t.h2, { textAlign: "center" }]}>{title}</Text>
      {body ? <Text style={[t.small, { textAlign: "center", marginTop: space.sm }]}>{body}</Text> : null}
      {action ? (
        <View style={{ marginTop: space.lg, alignSelf: "stretch", paddingHorizontal: space.xl }}>
          <Button label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={s.centre}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

/* Failed.
 *
 * The board shows "req_8f3a21 · 504" under the message. There is no
 * correlation id in this backend — the error envelope carries `code`,
 * `message` and sometimes `details`, and nothing else (see the error
 * middleware). So the identifier line is the two things that genuinely exist:
 * the error code and the HTTP status. Where the failure belongs to a request
 * that has a ref, the screen passes it as requestRef and it is shown first,
 * because a ref is the thing support can actually look up.
 *
 * "Nothing was charged" is opt-in rather than always printed: it is true of a
 * request that never reached a model, and a lie everywhere else. */
export function ErrorState({
  message,
  onRetry,
  code,
  status,
  requestRef,
  note,
}: {
  message: string;
  onRetry?: () => void;
  code?: string;
  status?: number;
  requestRef?: string | null;
  note?: string;
}) {
  const id = [requestRef, code, status ? String(status) : null].filter(Boolean).join(" · ");
  const copy = () => {
    void Clipboard.setStringAsync([message, id, new Date().toISOString()].filter(Boolean).join("\n"));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  return (
    <View style={s.centre}>
      <Text style={[t.h3, { textAlign: "center", color: colors.accent }]}>{message}</Text>
      {note ? <Text style={[t.small, { textAlign: "center", marginTop: space.sm }]}>{note}</Text> : null}
      {id ? <Text style={[t.mono, { marginTop: space.md }]}>{id}</Text> : null}
      <View style={{ flexDirection: "row", gap: space.md, marginTop: space.lg }}>
        {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : null}
        {id ? <Button label="Copy details" variant="quiet" onPress={copy} /> : null}
      </View>
    </View>
  );
}

/** Pulls the identifiers off an ApiError so screens do not each unpack it. */
export const errorParts = (e: unknown) =>
  e instanceof ApiError ? { code: e.code, status: e.status } : {};

/** Shown whenever onlineManager says the connection is gone. */
export function OfflineBar() {
  return (
    <View style={s.offline}>
      <Text style={[t.small, { color: colors.accentInk }]}>Offline — changes will be sent when you reconnect</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  largeTitle: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.md },
  largeTitleRow: { flexDirection: "row", alignItems: "flex-end", gap: space.md },
  section: { marginTop: space.xl },
  sectionLabel: { paddingHorizontal: space.lg, marginBottom: space.sm },
  sectionHead: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: space.md,
    paddingHorizontal: space.lg,
    marginBottom: space.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  rowRule: { borderTopWidth: hairline, borderTopColor: colors.line },
  rowNew: { backgroundColor: colors.wash, borderLeftWidth: 3, borderLeftColor: colors.accent },
  rowBody: { flex: 1 },
  pressed: { opacity: 0.6 },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    alignSelf: "flex-start",
  },
  btn: {
    minHeight: 46,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.lg,
  },
  /* A glyph alone wants a square, not a pill with a word's worth of air in
   * it. 46 keeps the tap target the size every other button has. */
  btnBare: { width: 46, paddingHorizontal: 0 },
  btnPrimary: { backgroundColor: colors.accent },
  /* The disabled fill. A flat wash rather than a faded accent, so the label
   * keeps its contrast instead of dissolving into the page. */
  btnPrimaryOff: { backgroundColor: colors.wash },
  btnSecondary: { backgroundColor: colors.surface, borderWidth: hairline, borderColor: colors.line },
  /* Quiet used to be bare text on the page: the right weight next to a
   * large title, but on a handset nothing said it could be tapped — the
   * Tasks header read as a heading with two words after it. It keeps the
   * light weight and the transparent ground, and gains the hairline that
   * every other tappable surface in the kit has. */
  btnQuiet: { backgroundColor: "transparent", borderWidth: hairline, borderColor: colors.line },
  field: {
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: colors.ink,
  },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  offline: { backgroundColor: colors.accent, paddingVertical: 6, alignItems: "center" },
  bone: { backgroundColor: colors.wash, borderRadius: 2 },
  queued: {
    backgroundColor: colors.wash,
    paddingVertical: 6,
    paddingHorizontal: space.lg,
    alignItems: "center",
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  undo: {
    position: "absolute",
    left: space.lg,
    right: space.lg,
    bottom: space.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.ink,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.button,
  },
});

/** The rule with a word in it — "or" on sign in, and nowhere else so far. */
/* Loading.
 *
 * A spinner says "something is happening"; a skeleton says "a list of rows is
 * coming, and here is where they will be". The second is why nothing jumps
 * when the data lands: these are drawn to Row's own geometry — same padding,
 * same two lines, same hairline — so the real rows replace them in place.
 *
 * Deliberately not animated. A shimmer on warm paper reads as a glitch, and
 * the thing it is covering usually arrives inside 300ms on a local network. */
export function Skeleton({ rows = 5, right = true }: { rows?: number; right?: boolean }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[s.row, i > 0 ? s.rowRule : null]}>
          <View style={{ flex: 1, gap: space.sm }}>
            <View style={[s.bone, { width: `${62 + ((i * 13) % 26)}%`, height: 15 }]} />
            <View style={[s.bone, { width: `${34 + ((i * 7) % 18)}%`, height: 11 }]} />
          </View>
          {right ? <View style={[s.bone, { width: 54, height: 18 }]} /> : null}
        </View>
      ))}
    </View>
  );
}

/* Offline.
 *
 * Two different facts, so two different bars. OfflineBar above says the
 * connection is gone; this one says work is waiting to go out, which stays
 * true for a moment after the connection returns while the queue drains.
 * The count comes from React Query's mutation cache — mutations run in
 * offlineFirst mode, so losing the network pauses them rather than failing
 * them, and they resume on their own. */
export function QueuedBar({ count }: { count: number }) {
  if (count < 1) return null;
  return (
    <View style={s.queued}>
      <Text style={[t.small, { color: colors.ink }]}>
        {count === 1 ? "1 message queued" : `${count} messages queued`} — sends when you are back online
      </Text>
    </View>
  );
}

/** A row that has not been sent yet: readable, clearly not finished. */
export function PendingRow({ title, meta, first }: { title: string; meta?: string; first?: boolean }) {
  return (
    <View style={[s.row, first ? null : s.rowRule, { opacity: 0.55 }]}>
      <View style={{ flex: 1 }}>
        <Text style={t.body} numberOfLines={2}>
          {title}
        </Text>
        {meta ? <Text style={[t.small, { marginTop: 2 }]}>{meta}</Text> : null}
      </View>
      <Pill label="Queued" />
    </View>
  );
}

/* Sending.
 *
 * The board puts "Sent to Claude Sonnet 5.5 · Undo" at the foot of the screen
 * for five seconds. Undo here is real: it calls the stop endpoint, which the
 * backend answers with { stopping: true }.
 *
 * It is not a guarantee, and the copy must not imply one. A request that has
 * already finished cannot be recalled — measured against this backend, whose
 * stub model answers in milliseconds, stop returns 200 and the request still
 * completes. onUndo therefore reports back whether anything was actually
 * stopped, and the bar says which happened. */
export function UndoBar({
  label,
  onUndo,
  seconds = 5,
  onDone,
}: {
  label: string;
  onUndo: () => Promise<boolean>;
  seconds?: number;
  onDone: () => void;
}) {
  const [left, setLeft] = useState(seconds);
  const [state, setState] = useState<"waiting" | "undoing" | "stopped" | "too-late">("waiting");
  /* An absolutely positioned child is laid out against its parent's padding
   * box, so Screen's safe-area padding does not move it: this bar clears the
   * navigation bar itself — unless a tab bar is already in the way. */
  const insets = useSafeAreaInsets();
  const underTabs = useUnderTabs();

  useEffect(() => {
    if (state !== "waiting") return;
    if (left <= 0) {
      onDone();
      return;
    }
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left, state, onDone]);

  const press = () => {
    setState("undoing");
    void Haptics.selectionAsync();
    onUndo()
      .then((stopped) => {
        setState(stopped ? "stopped" : "too-late");
        setTimeout(onDone, 2200);
      })
      .catch(() => {
        setState("too-late");
        setTimeout(onDone, 2200);
      });
  };

  const text =
    state === "stopped"
      ? "Stopped."
      : state === "too-late"
        ? "Too late — it had already finished."
        : state === "undoing"
          ? "Stopping…"
          : label;

  return (
    <View style={[s.undo, { bottom: space.lg + (underTabs ? 0 : insets.bottom) }]}>
      <Text style={[t.small, { color: colors.accentInk, flex: 1 }]} numberOfLines={2}>
        {text}
      </Text>
      {state === "waiting" ? (
        <Pressable onPress={press} hitSlop={10} accessibilityRole="button">
          <Text style={[t.small, { color: colors.accentInk, fontFamily: "Inter_600SemiBold" }]}>
            Undo {left}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* One bar, split by where the work went.
 *
 * The monitoring board's rule for intake: "One bar splits model, rules and
 * unavailable. Everything else is a rule." A row of three pie charts would
 * say the same thing three times; one bar says it once and the proportions
 * are legible at a glance.
 *
 * With nothing classified yet the bar renders as an empty track rather than
 * disappearing, so the section does not collapse when the service is down. */
export function SplitBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface }}>
      <View style={{ flexDirection: "row", height: 10, borderRadius: 2, overflow: "hidden", backgroundColor: colors.wash }}>
        {total > 0
          ? parts.map((p) =>
              p.value > 0 ? (
                <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} />
              ) : null,
            )
          : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md, marginTop: space.md }}>
        {parts.map((p) => (
          <View key={p.label} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: p.color }} />
            <Text style={t.small}>
              {p.label} {p.value}
              {total > 0 ? ` · ${Math.round((p.value / total) * 100)}%` : ""}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A label and a value on one line — the shape most of monitoring is. */
export function Stat({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: space.lg,
          paddingHorizontal: space.lg,
          paddingVertical: 10,
          backgroundColor: colors.surface,
        },
        first ? null : { borderTopWidth: hairline, borderTopColor: colors.line },
      ]}
    >
      <Text style={t.small}>{label}</Text>
      <Text style={[t.body, { fontVariant: ["tabular-nums"] }]}>{value}</Text>
    </View>
  );
}
