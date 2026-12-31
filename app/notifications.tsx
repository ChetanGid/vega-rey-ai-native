import { Fragment } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { Empty, ErrorState, errorParts, Pill, Screen, Skeleton } from "../src/components/ui";
import { Icon } from "../src/components/Icon";
import { errorText, fmtTime } from "../src/lib/api";
import {
  dayOf,
  hrefFor,
  unbuiltNote,
  useMarkAllRead,
  useMarkRead,
  useNotifications,
} from "../src/lib/notifications";
import { colors, hairline, space, type as t } from "../src/theme";

/* The bell.
 *
 * Workflow 4's board promises "we'll notify you when a request finishes, when a
 * task is assigned and when a proposal needs you". A push is the phone telling
 * you; this is the list of everything it told you, which is the part the server
 * actually keeps. Without it a notification you swiped away is gone for good.
 *
 * Every row carries a link written by the server, so the bell is also how the
 * approval screen is reached — there is no approvals list in this app yet. */
export default function Notifications() {
  const { data, kind, loading, isError, error, refetch, trackerDown } = useNotifications();
  const markRead = useMarkAllRead();
  const readOne = useMarkRead();

  const rows = data?.notifications ?? [];
  const unread = data?.unreadCount ?? 0;

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Notifications",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />
      <View style={st.head}>
        {/* The nav bar already says "Notifications"; repeating it here would
            be the same word twice in 40 pixels. This line carries the count. */}
        <View style={{ flex: 1 }}>
          <Text style={t.h3}>
            {unread > 0 ? `${unread} unread` : rows.length ? "All read" : "Nothing yet"}
          </Text>
        </View>
        {unread > 0 ? (
          <Pressable
            onPress={() => markRead.mutate()}
            disabled={markRead.isPending}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Mark all as read"
            style={({ pressed }) => [st.markAll, pressed ? { opacity: 0.6 } : null]}
          >
            <Text style={[t.small, { color: colors.accent, fontWeight: "600" }]}>
              {markRead.isPending ? "Marking…" : "Mark all read"}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* The tracker is a second service with its own feed. When it is wired
          up and will not answer, the list is short by an unknown amount, and
          saying nothing would make that look like a quiet day. */}
      {trackerDown ? (
        <Text style={[t.small, st.warn]}>
          The Tracker&rsquo;s own notifications could not be loaded. Everything below is from Vega Rey.
        </Text>
      ) : null}

      {loading ? (
        <Skeleton rows={6} />
      ) : isError ? (
        <ErrorState message={errorText(error)} {...errorParts(error)} onRetry={() => void refetch()} />
      ) : rows.length === 0 ? (
        <Empty
          title="Nothing to tell you"
          body={
            kind === "freelancer"
              ? "When a bid of yours is picked, an award needs answering, work comes back or money is paid, it lands here."
              : "When someone answers a question, gives you a task or sends a proposal your way, it lands here."
          }
        />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
          {rows.map((n, i) => {
            const prev = rows[i - 1];
            const heading = dayOf(n.createdAt);
            const newDay = !prev || dayOf(prev.createdAt) !== heading;
            const href = hrefFor(n.link);
            const unbuilt = href ? null : unbuiltNote(n);

            return (
              <Fragment key={n.id}>
                {newDay ? (
                  <Text style={[t.label, st.day]}>{heading}</Text>
                ) : null}
                <Pressable
                  onPress={
                    href
                      ? () => {
                          /* Read it and open it, in that order — the same as
                             the website. Opening the thing is what makes it
                             read; leaving the dot behind makes the count a
                             number nobody trusts. */
                          readOne(n);
                          router.push(href);
                        }
                      : undefined
                  }
                  style={({ pressed }) => [
                    st.row,
                    newDay ? null : st.rule,
                    !n.readAt ? st.unread : null,
                    pressed && href ? { opacity: 0.6 } : null,
                  ]}
                  accessibilityRole={href ? "button" : "text"}
                >
                  {/* The unread mark is a dot, not a bold title: a title that
                      changes weight when read makes the whole list jump. */}
                  <View style={[st.dot, n.readAt ? { backgroundColor: "transparent" } : null]} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={t.h3}>{n.title}</Text>
                    {n.body ? (
                      <Text style={[t.small, { marginTop: 2 }]} numberOfLines={2}>
                        {n.body}
                      </Text>
                    ) : null}
                    <View style={st.meta}>
                      <Text style={t.mono}>{fmtTime(n.createdAt)}</Text>
                      {unbuilt ? <Pill label="Web only" /> : null}
                    </View>
                    {unbuilt ? (
                      <Text style={[t.small, { marginTop: 4, color: colors.dim }]}>{unbuilt}</Text>
                    ) : null}
                  </View>
                  {href ? <Icon name="chevron" size={18} color={colors.dim} /> : null}
                </Pressable>
              </Fragment>
            );
          })}
        </ScrollView>
      )}
    </Screen>
  );
}

const st = {
  head: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  markAll: { paddingVertical: space.xs, paddingLeft: space.md },
  warn: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.md,
    backgroundColor: colors.wash,
    color: colors.ink,
  },
  day: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.sm,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.ink,
    marginHorizontal: 0,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  rule: { borderTopWidth: hairline, borderTopColor: colors.line },
  unread: { backgroundColor: colors.bg },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
    marginTop: 7,
  },
  meta: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.sm,
    marginTop: space.sm,
  },
};
