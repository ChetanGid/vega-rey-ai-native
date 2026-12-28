import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { Empty, errorParts, ErrorState, OfflineBar, Row, Screen, Skeleton } from "../src/components/ui";
import { useOnline } from "../src/lib/useOnline";
import { errorText, fmtTime } from "../src/lib/api";
import { useQuestions, type Thread } from "../src/lib/questions";
import { colors, space, type as t } from "../src/theme";

/* Workflow 7, step 1 — questions people sent you.
 *
 * One row per colleague, not one per question: a phone list of eleven rows
 * from the same person is unreadable, and you answer a person, not a queue.
 * The red number is how many of theirs are still on you. */
export default function Questions() {
  const online = useOnline();
  const q = useQuestions();

  const waitingOnYou = q.threads.filter((x) => x.waiting > 0);
  const answered = q.threads.filter((x) => x.waiting === 0);

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Questions",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
        Colleagues who asked you with @
      </Text>

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            tintColor={colors.accent}
            onRefresh={() => void q.refetch()}
          />
        }
      >
        {q.isPending ? (
          <Skeleton rows={4} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : q.threads.length === 0 ? (
          <Empty
            title="Nobody has asked you anything"
            body="When a colleague types @ and your name, their question lands here as a thread."
          />
        ) : (
        
          <>
            <Group label="Waiting for you" threads={waitingOnYou} />
            <Group label="Answered" threads={answered} />
        
          </>
        
        )}
      </ScrollView>
    </Screen>
  );
}

function Group({ label, threads }: { label: string; threads: Thread[] }) {
  if (!threads.length) return null;
  return (
    <View>
      <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
        {label}
      </Text>
      {threads.map((thread, i) => {
        /* The newest question, open one first — that is what the row is about. */
        const open = thread.items.filter((a) => a.status === "OFFERED" || a.status === "ACCEPTED");
        const show = open[0] ?? thread.items[thread.items.length - 1];
        return (
          <Row
            key={thread.askerId}
            first={i === 0}
            title={thread.askerName}
            meta={show?.request.question ?? ""}
            highlight={thread.waiting > 0}
            onPress={() =>
              router.push({ pathname: "/questions/[asker]", params: { asker: thread.askerId } })
            }
            right={
              thread.waiting > 0 ? (
                <View style={badge}>
                  <Text style={[t.label, { color: colors.accentInk, letterSpacing: 0 }]}>
                    {thread.waiting}
                  </Text>
                </View>
              ) : (
                <Text style={t.small}>{fmtTime(thread.lastAt)}</Text>
              )
            }
          />
        );
      })}
    </View>
  );
}

const badge = {
  width: 22,
  height: 22,
  borderRadius: 11,
  backgroundColor: colors.accent,
  alignItems: "center" as const,
  justifyContent: "center" as const,
};
