import { View, Text } from "react-native";
import { Pill } from "./ui";
import { type Classification } from "../lib/api";
import { colors, hairline, space, type as t } from "../theme";

/* "What Vega Rey read" — the board's step 2.
 *
 * Classification runs at intake and is attached to the request, not to a
 * message: `GET /conversations/:id/messages` returns `requests[]`, each with a
 * `classification` or null. It is shown under the message that caused it.
 *
 * Null is the normal case on a development backend: classification comes from
 * the AI service, and when that is not connected the field is null rather than
 * empty — so this renders nothing at all rather than a row of dashes.
 *
 * Confidence is a 0..1 float. It is drawn as a bar as well as a number because
 * "0.38" and "0.91" read as similar at a glance and the bars do not. */
export function Reading({ c }: { c: Classification }) {
  const industries = c.industries.slice(0, 3);

  return (
    <View style={st.box}>
      <Text style={t.label}>What Vega Rey read</Text>

      {industries.map((ind) => (
        <View key={ind.name} style={st.row}>
          <View style={st.rowHead}>
            <Text style={[t.small, { color: colors.ink, flex: 1 }]}>{ind.name}</Text>
            <Text style={t.mono}>{Math.round(ind.confidence * 100)}%</Text>
          </View>
          <View style={st.track}>
            <View style={[st.fill, { width: `${Math.max(2, Math.round(ind.confidence * 100))}%` }]} />
          </View>
          {ind.reason ? (
            <Text style={[t.small, { marginTop: 4, color: colors.dim }]} numberOfLines={2}>
              {ind.reason}
            </Text>
          ) : null}
        </View>
      ))}

      <View style={st.pills}>
        <Pill label={c.intent === "SMALL_TALK" ? "Small talk" : c.intent === "ACTION" ? "Action" : "Question"} tone="accent" />
        {c.actionKinds.map((k) => (
          <Pill key={k} label={k} tone="accent" />
        ))}
        {c.budget ? <Pill label={c.budget.text ?? `${c.budget.currency} ${c.budget.amount}`} tone="warn" /> : null}
        <Pill
          label={c.requiresApproval ? "Needs approval" : "No approval needed"}
          tone={c.requiresApproval ? "warn" : "ok"}
        />
      </View>

      {c.engines.length ? (
        <Text style={[t.small, { marginTop: space.sm }]}>
          Engines: {c.engines.map((e) => e.id).join(", ")}
        </Text>
      ) : null}

      {/* The provenance line. `decidedBy` is the honest part: RULES means no
          model was involved, UNAVAILABLE means the service was down and the
          request went through anyway. */}
      <Text style={[t.mono, st.foot]}>
        {c.decidedBy === "MODEL" ? c.model ?? "model" : c.decidedBy === "RULES" ? "rules, no model" : "service unavailable"}
        {c.confidence !== null ? ` · ${c.confidence.toFixed(2)}` : ""}
        {c.latencyMs !== null ? ` · ${c.latencyMs} ms` : ""}
      </Text>
      {c.fallbackReason ? (
        <Text style={[t.small, { marginTop: 4, color: colors.warn }]}>{c.fallbackReason}</Text>
      ) : null}
    </View>
  );
}

const st = {
  box: {
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: space.md,
    marginTop: space.sm,
  },
  row: { paddingVertical: 7, borderBottomWidth: hairline, borderBottomColor: colors.line },
  rowHead: { flexDirection: "row" as const, alignItems: "baseline" as const, gap: space.sm },
  track: { height: 3, backgroundColor: colors.wash, marginTop: 6 },
  fill: { height: 3, backgroundColor: colors.accent },
  pills: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: space.sm,
    marginTop: space.md,
  },
  foot: {
    marginTop: space.sm,
    paddingTop: space.sm,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
};
