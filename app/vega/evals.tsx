import { useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Button, Empty, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton } from "../../src/components/ui";
import { useOnline } from "../../src/lib/useOnline";
import { Chip, chipRow, Sheet, sheetInput } from "../../src/components/Sheet";
import { errorText, fmtTime, modelName, type EvalCase, type EvalRun } from "../../src/lib/api";
import { expectLabel, expectTone, useEvalActions, useEvals, useVegaSettings } from "../../src/lib/vega";
import { colors, fonts, hairline, space, type as t } from "../../src/theme";

/* Workflow 11, step 4 — prove it still works.
 *
 * Each case is a question plus what the answer must and must not contain.
 * Running them is also the gate on the model picker: a model can only be
 * chosen once every case has passed on it in the last seven days, which is
 * why the run button asks which model rather than assuming the current one. */
export default function VegaEvals() {
  const online = useOnline();
  const { cases, runs } = useEvals();
  const { addCase, run } = useEvalActions();
  const settings = useVegaSettings();

  const [adding, setAdding] = useState(false);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const list = cases.data?.cases ?? [];
  const history = runs.data?.runs ?? [];

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Cases and runs",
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
            refreshing={cases.isRefetching}
            tintColor={colors.accent}
            onRefresh={() => void cases.refetch()}
          />
        }
      >
        {cases.isPending ? (
          <Skeleton rows={5} />
        ) : cases.isError ? (
          <ErrorState message={errorText(cases.error)} {...errorParts(cases.error)} onRetry={() => void cases.refetch()} />
        ) : (
          <>
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingVertical: space.sm }]}>
              A case is a question plus what the answer must and must not contain.
            </Text>

            {list.length === 0 ? (
              <Empty title="No cases yet" body="Write one and you can prove any model still answers the way you need." />
            ) : (
              list.map((c, i) => <Case key={c.id} c={c} n={i + 1} first={i === 0} />)
            )}

            <View style={{ padding: space.lg, gap: space.sm }}>
              <Button label="Run the evals" onPress={() => setRunning(true)} />
              <Button variant="quiet" label="New case" onPress={() => setAdding(true)} />
            </View>

            <Text style={[t.label, { paddingHorizontal: space.lg, paddingBottom: space.sm }]}>
              Past runs
            </Text>
            {history.length === 0 ? (
              <Text style={[t.small, { paddingHorizontal: space.lg }]}>Never run.</Text>
            ) : (
              history.map((r, i) => (
                <RunRow key={r.id} r={r} first={i === 0} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
              ))
            )}
          </>
        )}
      </ScrollView>

      <Sheet
        visible={running}
        onClose={() => setRunning(false)}
        locked={run.isPending}
        title="Run the evals"
        subtitle={`${list.length} ${list.length === 1 ? "case" : "cases"} against one model`}
      >
        {running ? (
          <RunBody
            models={settings.data?.settings.models ?? []}
            busy={run.isPending}
            error={run.isError ? errorText(run.error) : null}
            result={run.data?.run ?? null}
            onRun={(model) => run.mutate(model)}
            onClose={() => {
              run.reset();
              setRunning(false);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        locked={addCase.isPending}
        title="New case"
        subtitle="What must the answer contain, and never contain?"
      >
        {adding ? (
          <CaseBody
            busy={addCase.isPending}
            error={addCase.isError ? errorText(addCase.error) : null}
            onAdd={(b) => addCase.mutate(b, { onSuccess: () => setAdding(false) })}
            onCancel={() => setAdding(false)}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

function Case({ c, n, first }: { c: EvalCase; n: number; first: boolean }) {
  const parts = [
    c.mustInclude.length ? `must say ${c.mustInclude.map((w) => `“${w}”`).join(", ")}` : null,
    c.mustNotInclude.length ? `never ${c.mustNotInclude.map((w) => `“${w}”`).join(", ")}` : null,
  ].filter(Boolean);
  return (
    <Row
      first={first}
      title={c.question}
      meta={`Case ${n} · ${expectLabel(c.expect)}${parts.length ? ` · ${parts.join(" · ")}` : ""}`}
      right={<Pill label={shortExpect(c.expect)} tone={expectTone(c.expect)} />}
    />
  );
}

const shortExpect = (e: EvalCase["expect"]) =>
  e === "ANSWER" ? "Answer" : e === "REFUSE" ? "Refuse" : "Don’t know";

function RunRow({
  r,
  first,
  open,
  onToggle,
}: {
  r: EvalRun;
  first: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const all = r.passed === r.total;
  return (
    <View>
      <Row
        first={first}
        title={modelName(r.model)}
        meta={fmtTime(r.createdAt)}
        onPress={r.results?.length ? onToggle : undefined}
        right={
          <Text style={[t.body, { fontWeight: "600", color: all ? colors.ok : colors.accent }]}>
            {r.passed} / {r.total}
          </Text>
        }
      />
      {/* A run is only useful if you can read what the model actually said —
          the number alone tells you nothing about why a case failed. */}
      {open
        ? (r.results ?? []).map((x) => (
            <View key={x.caseId} style={st.result}>
              <Text style={[t.small, { color: x.pass ? colors.ok : colors.accent, fontWeight: "600" }]}>
                {x.pass ? "Passed" : "Failed"} — {x.why}
              </Text>
              <Text style={[t.body, { marginTop: 2 }]}>{x.question}</Text>
              <Text style={[t.small, { marginTop: 4, fontStyle: "italic" }]}>“{x.reply}”</Text>
            </View>
          ))
        : null}
    </View>
  );
}

function RunBody({
  models,
  busy,
  error,
  result,
  onRun,
  onClose,
}: {
  models: { id: string; label: string }[];
  busy: boolean;
  error: string | null;
  result: EvalRun | null;
  onRun: (model: string) => void;
  onClose: () => void;
}) {
  const [model, setModel] = useState(models[0]?.id ?? "");

  if (result) {
    const all = result.passed === result.total;
    return (
      <View>
        <Text style={[t.h3, { color: all ? colors.ok : colors.accent }]}>
          {result.passed} of {result.total} passed
        </Text>
        <Text style={[t.small, { marginTop: 4 }]}>on {modelName(result.model)}</Text>
        {(result.results ?? []).map((x) => (
          <View key={x.caseId} style={{ marginTop: space.md }}>
            <Text style={[t.small, { color: x.pass ? colors.ok : colors.accent, fontWeight: "600" }]}>
              {x.pass ? "Passed" : "Failed"} — {x.why}
            </Text>
            <Text style={t.body}>{x.question}</Text>
          </View>
        ))}
        <View style={{ marginTop: space.lg }}>
          <Button label="Done" onPress={onClose} />
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text style={[t.body, { marginBottom: space.md }]}>
        Every case runs against the model you pick. A passing run is also what lets you choose that
        model for Vega Rey.
      </Text>
      <View style={chipRow}>
        {models.map((m) => (
          <Chip key={m.id} label={m.label} small on={model === m.id} onPress={() => setModel(m.id)} />
        ))}
      </View>
      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}
      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button label="Run" disabled={!model} loading={busy} onPress={() => onRun(model)} />
        <Button variant="quiet" label="Cancel" onPress={onClose} />
      </View>
    </View>
  );
}

function CaseBody({
  busy,
  error,
  onAdd,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onAdd: (b: {
    question: string;
    expect: EvalCase["expect"];
    mustInclude: string[];
    mustNotInclude: string[];
  }) => void;
  onCancel: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [expect, setExpect] = useState<EvalCase["expect"]>("ANSWER");
  const [must, setMust] = useState("");
  const [never, setNever] = useState("");

  /* The server wants three characters. Saying so here keeps the refusal out
     of the red box. */
  const ok = question.trim().length >= 3;
  const words = (s: string) =>
    s
      .split(",")
      .map((w) => w.trim())
      .filter(Boolean);

  return (
    <View>
      <Text style={[t.label, { marginBottom: 6 }]}>Question</Text>
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder="What is our leave policy?"
        placeholderTextColor={colors.dim}
        editable={!busy}
        style={sheetInput}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>The answer</Text>
      <View style={chipRow}>
        {(["ANSWER", "REFUSE", "DONT_KNOW"] as const).map((e) => (
          <Chip key={e} label={expectLabel(e)} small on={expect === e} onPress={() => setExpect(e)} />
        ))}
      </View>

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>
        Must say (comma separated)
      </Text>
      <TextInput
        value={must}
        onChangeText={setMust}
        placeholder="Vega Rey"
        placeholderTextColor={colors.dim}
        editable={!busy}
        style={st.line}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Must never say</Text>
      <TextInput
        value={never}
        onChangeText={setNever}
        placeholder="ChatGPT, OpenAI"
        placeholderTextColor={colors.dim}
        editable={!busy}
        style={st.line}
      />

      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Add case"
          disabled={!ok}
          loading={busy}
          onPress={() =>
            onAdd({
              question: question.trim(),
              expect,
              mustInclude: words(must),
              mustNotInclude: words(never),
            })
          }
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

const st = {
  result: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    backgroundColor: colors.wash,
  },
  line: {
    borderWidth: hairline,
    borderColor: colors.line,
    padding: space.md,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
};
