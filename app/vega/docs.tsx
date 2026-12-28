import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Button, Empty, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton } from "../../src/components/ui";
import { useOnline } from "../../src/lib/useOnline";
import { Sheet, sheetInput } from "../../src/components/Sheet";
import { errorText, fmtTime, type KnowledgeDoc } from "../../src/lib/api";
import { useDocActions, useDocs } from "../../src/lib/vega";
import { colors, fonts, hairline, space, type as t } from "../../src/theme";

/* Workflow 11, step 3 — what Vega Rey is allowed to know.
 *
 * Title, section, text, and who it may be quoted to. The audience is enforced
 * server-side on every answer, so it is a real permission rather than a label
 * on a list. A document arrives APPROVED; retiring it takes it out of the
 * answers without deleting it. */
export default function VegaDocs() {
  const online = useOnline();
  const q = useDocs();
  const { add, setStatus } = useDocActions();
  const [adding, setAdding] = useState(false);

  const docs = q.data?.documents ?? [];

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Documents",
          headerBackTitle: "Vega",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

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
        ) : (
          <>
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingVertical: space.sm }]}>
              Vega Rey answers from these. Who may be quoted a document is enforced on every answer,
              not just shown here.
            </Text>

            {docs.length === 0 ? (
              <Empty
                title="Nothing in the knowledge base"
                body="Paste a policy, a process or a FAQ and Vega Rey can answer from it instead of guessing."
              />
            ) : (
              docs.map((d, i) => <Doc key={d.id} d={d} first={i === 0} onRetire={setStatus.mutate} />)
            )}
            <View style={{ padding: space.lg }}>
              <Button label="Add a document" onPress={() => setAdding(true)} />
            </View>
          </>
        )}
      </ScrollView>

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        locked={add.isPending}
        title="Add a document"
        subtitle="Vega Rey will answer from it"
      >
        {adding ? (
          <AddBody
            busy={add.isPending}
            error={add.isError ? errorText(add.error) : null}
            onAdd={(body) => add.mutate(body, { onSuccess: () => setAdding(false) })}
            onCancel={() => setAdding(false)}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

function Doc({
  d,
  first,
  onRetire,
}: {
  d: KnowledgeDoc;
  first: boolean;
  onRetire: (v: { id: string; status: "APPROVED" | "RETIRED" }) => void;
}) {
  const retired = d.status === "RETIRED";
  return (
    <Row
      first={first}
      title={d.title}
      meta={`${d.audience === "LEADERS" ? "Leaders only" : "Everyone"} · ${d.chunks} ${d.chunks === 1 ? "chunk" : "chunks"} · v${d.version} · ${fmtTime(d.createdAt)}`}
      onPress={() => onRetire({ id: d.id, status: retired ? "APPROVED" : "RETIRED" })}
      right={<Pill label={retired ? "Retired" : "In use"} tone={retired ? "default" : "ok"} />}
    />
  );
}

function AddBody({
  busy,
  error,
  onAdd,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onAdd: (b: { title: string; text: string; audience: "EVERYONE" | "LEADERS" }) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [audience, setAudience] = useState<"EVERYONE" | "LEADERS">("EVERYONE");

  /* The server wants more than a line: "Paste at least a few sentences."
     Forty characters is roughly that, and saying so here beats a red box. */
  const ok = title.trim().length >= 1 && text.trim().length >= 40;

  return (
    <View>
      <Text style={[t.label, { marginBottom: 6 }]}>Title</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Leave policy 2026"
        placeholderTextColor={colors.dim}
        editable={!busy}
        style={sheetInput}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Text</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Everyone gets 24 days plus public holidays…"
        placeholderTextColor={colors.dim}
        multiline
        editable={!busy}
        style={st.text}
      />
      {text.trim().length > 0 && text.trim().length < 40 ? (
        <Text style={[t.small, { marginTop: 6 }]}>Paste at least a few sentences.</Text>
      ) : null}

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>
        Who may Vega Rey answer from it?
      </Text>
      {(
        [
          ["EVERYONE", "Everyone in the company", null],
          ["LEADERS", "Leaders only", "Hidden from everyone else’s answers"],
        ] as const
      ).map(([id, label, sub]) => (
        <Pressable
          key={id}
          onPress={() => setAudience(id)}
          disabled={busy}
          style={st.radioRow}
          accessibilityRole="radio"
          accessibilityState={{ selected: audience === id }}
        >
          <View style={[st.dot, audience === id ? st.dotOn : null]}>
            {audience === id ? <View style={st.pip} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[t.body, audience === id ? { fontFamily: fonts.bodySemi } : null]}>
              {label}
            </Text>
            {sub ? <Text style={t.small}>{sub}</Text> : null}
          </View>
        </Pressable>
      ))}

      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Add document"
          disabled={!ok}
          loading={busy}
          onPress={() => onAdd({ title: title.trim(), text: text.trim(), audience })}
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

const st = {
  text: {
    borderWidth: hairline,
    borderColor: colors.line,
    padding: space.md,
    minHeight: 110,
    maxHeight: 200,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
    textAlignVertical: "top" as const,
  },
  radioRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.dim,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginTop: 2,
  },
  dotOn: { borderColor: colors.accent },
  pip: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: colors.accent },
};
