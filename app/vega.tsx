import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { Button, Empty, errorParts, ErrorState, OfflineBar, Row, Screen, Skeleton } from "../src/components/ui";
import { useOnline } from "../src/lib/useOnline";
import { Icon } from "../src/components/Icon";
import { Sheet } from "../src/components/Sheet";
import { useRoles } from "../src/lib/auth";
import { errorText, modelName, type VegaSettings } from "../src/lib/api";
import { useEvalActions, useEvals, useDocs, useSaveModels, useTraces, useVegaSettings } from "../src/lib/vega";
import { colors, fonts, hairline, space, type as t } from "../src/theme";

/* Workflow 11, steps 1 and 2 — the control room.
 *
 * Four levers: models, documents, cases, traces. Everything here changes how
 * Vega Rey answers everyone, which is why the page is leaders-only and why
 * the model picker is honest about the gate in front of it. */
export default function Vega() {
  const online = useOnline();
  const { pages } = useRoles();
  const q = useVegaSettings();
  const docs = useDocs();
  const { cases, runs } = useEvals();
  const traces = useTraces();

  const [picking, setPicking] = useState<"strong" | "small" | null>(null);

  const s = q.data?.settings;
  const lastRun = runs.data?.runs?.[0];

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Vega Control",
          headerBackTitle: "Back",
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
        {!pages?.vegaControl ? (
          <Empty
            title="This is the control room"
            body="Which models answer, what Vega Rey is allowed to know, and whether its answers still pass. It is kept to the people who run it."
          />
        ) : q.isPending ? (
          <Skeleton rows={5} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : (
          <>
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingVertical: space.sm }]}>
              What Vega Rey knows, which models it uses, and whether its answers still pass.
            </Text>

            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }]}>
              Vega Rey’s models
            </Text>
            <Row
              first
              title="Harder questions"
              meta={modelLine(s, "strong")}
              onPress={() => setPicking("strong")}
              right={<Icon name="chevron" size={16} color={colors.dim} />}
            />
            <Row
              title="Small talk and short questions"
              meta={modelLine(s, "small")}
              onPress={() => setPicking("small")}
              right={<Icon name="chevron" size={16} color={colors.dim} />}
            />

            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
              Sections
            </Text>
            <Row
              first
              title="Documents"
              meta={`${docs.data?.documents?.length ?? 0} in the knowledge base`}
              onPress={() => router.push("/vega/docs")}
              right={<Icon name="chevron" size={16} color={colors.dim} />}
            />
            <Row
              title="Cases and runs"
              meta={
                lastRun
                  ? `${cases.data?.cases?.length ?? 0} cases · last run ${lastRun.passed} of ${lastRun.total}`
                  : `${cases.data?.cases?.length ?? 0} cases · never run`
              }
              onPress={() => router.push("/vega/evals")}
              right={<Icon name="chevron" size={16} color={colors.dim} />}
            />
            <Row
              title="Recent answers"
              meta={`${traces.data?.traces?.length ?? 0} traces`}
              onPress={() => router.push("/vega/traces")}
              right={<Icon name="chevron" size={16} color={colors.dim} />}
            />
          </>
        )}
      </ScrollView>

      {s ? (
        <ModelSheet
          which={picking}
          settings={s}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </Screen>
  );
}

function modelLine(s: VegaSettings | undefined, which: "strong" | "small") {
  if (!s) return "";
  const chosen = which === "strong" ? s.strongModel : s.smallModel;
  const effective = which === "strong" ? s.effective.strong : s.effective.small;
  /* "Server default" is a real choice, not an empty one: it follows the
     backend when that changes. So the row says both — what you picked, and
     what that resolves to today. */
  return chosen ? modelName(chosen) : `Server default · ${modelName(effective)}`;
}

/* Step 2 — pick a model, or don't.
 *
 * The 409 the server returns is the point of this sheet: a model can only be
 * chosen after every eval passed on it in the last seven days. Saying that
 * before Save is tapped, and offering the run from here, is the difference
 * between a setting and a dead end. */
function ModelSheet({
  which,
  settings,
  onClose,
}: {
  which: "strong" | "small" | null;
  settings: VegaSettings;
  onClose: () => void;
}) {
  const save = useSaveModels();
  const { run } = useEvalActions();
  const current = which === "strong" ? settings.strongModel : settings.smallModel;
  const [pick, setPick] = useState<string | null>(current);

  const options: (string | null)[] = [null, ...settings.models.map((m) => m.id)];
  const blocked = save.isError && (save.error as { code?: string })?.code !== "MODEL_UNKNOWN";

  return (
    <Sheet
      visible={which !== null}
      onClose={onClose}
      locked={save.isPending || run.isPending}
      title={which === "strong" ? "Harder questions" : "Small talk and short questions"}
      subtitle={
        which === "strong"
          ? "Used when the router decides a question needs the strong model."
          : "Used for greetings and one-liners."
      }
    >
      <View>
        {options.map((id) => (
          <Pressable
            key={id ?? "default"}
            onPress={() => setPick(id)}
            disabled={save.isPending}
            style={st.radioRow}
            accessibilityRole="radio"
            accessibilityState={{ selected: pick === id }}
          >
            <View style={[st.dot, pick === id ? st.dotOn : null]}>
              {pick === id ? <View style={st.pip} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[t.body, pick === id ? { fontFamily: fonts.bodySemi } : null]}>
                {id ? modelName(id) : "Server default"}
              </Text>
              {!id ? (
                <Text style={t.small}>
                  {modelName(which === "strong" ? settings.effective.strong : settings.effective.small)}{" "}
                  today
                </Text>
              ) : null}
            </View>
          </Pressable>
        ))}

        <Text style={[t.small, { marginTop: space.md }]}>
          Vega Rey switches to a model only after every eval has passed on it in the last seven
          days. Server default is always allowed.
        </Text>

        {save.isError ? (
          <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
            {errorText(save.error)}
          </Text>
        ) : null}
        {run.isSuccess ? (
          <Text style={[t.small, { color: colors.ok, marginTop: space.sm }]}>
            {run.data.run.passed} of {run.data.run.total} passed on {modelName(run.data.run.model)}.
            Try saving again.
          </Text>
        ) : null}

        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button
            label="Save"
            loading={save.isPending}
            onPress={() =>
              save.mutate(
                which === "strong"
                  ? { strongModel: pick, smallModel: settings.smallModel }
                  : { strongModel: settings.strongModel, smallModel: pick },
                { onSuccess: onClose },
              )
            }
          />
          {/* Only offered once the server has actually refused, and only for a
              real model — running the evals to pick the server default would
              be theatre. */}
          {blocked && pick ? (
            <Button
              variant="quiet"
              label={`Run the evals on ${modelName(pick)}`}
              loading={run.isPending}
              onPress={() => run.mutate(pick)}
            />
          ) : null}
          <Button variant="quiet" label="Cancel" onPress={onClose} />
        </View>
      </View>
    </Sheet>
  );
}

const st = {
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
