import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Button, Pill } from "./ui";
import { type JobTokenStatus, type JobTokenView, type PlanView } from "../lib/api";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Workflow 6, steps 3 and 4 — VEGA's plan.
 *
 * A plan is a list of job tokens: COMPOSE builds the prompts, TASK does the
 * work, CHECK verifies a result it did not write. Before the engines start,
 * the minister who owns the industry sign-off reads every prompt and may
 * rewrite it — that is `promptOwner` on the approval.
 *
 * POST /approvals/:id/prompts takes only the tokens whose prompt changed, so
 * approving an untouched plan sends an empty array. That is the shape the
 * endpoint is built for (`approvePrompts(requestId, tokens = [])`), not an
 * optimisation invented here.
 *
 * Nothing on this screen is drivable on a backend with no AI service: with
 * AI_SERVICE_URL unset the classifier returns nothing, a request is never held
 * for review, and no plan is ever written. The component is built against the
 * typed shape so it is right when that service is connected. */

const TONE: Record<JobTokenStatus, "default" | "accent" | "ok" | "warn"> = {
  DRAFT: "default",
  READY: "accent",
  ACTIVE: "warn",
  BLOCKED: "warn",
  IN_REVIEW: "warn",
  ACCEPTED: "ok",
  REJECTED: "warn",
  REVISED: "accent",
};

const KIND_NOTE: Record<JobTokenView["kind"], string> = {
  COMPOSE: "builds the prompts",
  TASK: "does the work",
  CHECK: "verifies the result",
};

export function Plan({
  plan,
  canEditPrompts,
  onApprovePrompts,
  busy,
}: {
  plan: PlanView;
  /** True only while the plan is still waiting on its prompts and I own them. */
  canEditPrompts: boolean;
  onApprovePrompts: (edits: { id: string; prompt: string }[]) => void;
  busy: boolean;
}) {
  /* Edits are held here until Approve prompts. Leaving the screen loses them,
     which is the right trade: a half-rewritten prompt saved silently is worse
     than typing it again. */
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(null);

  const changed = Object.entries(edits)
    .filter(([id, text]) => {
      const token = plan.tokens.find((x) => x.id === id);
      return token && text.trim() && text.trim() !== (token.prompt ?? "").trim();
    })
    .map(([id, prompt]) => ({ id, prompt: prompt.trim() }));

  return (
    <View>
      <View style={st.head}>
        <Text style={t.label}>VEGA&rsquo;s plan</Text>
        <Pill label={`${plan.tokens.length} job tokens`} tone="accent" />
      </View>
      <Text style={st.goal}>{plan.goal}</Text>

      {plan.tokens.map((token) => {
        const open = openId === token.id;
        const draft = edits[token.id] ?? token.prompt ?? "";
        const edited = token.promptEdited || draft.trim() !== (token.prompt ?? "").trim();

        return (
          <View key={token.id} style={st.token}>
            <View style={st.tokenTop}>
              <Text style={st.engine}>{token.engineLabel || token.engine}</Text>
              <View style={{ flex: 1 }} />
              <Pill label={token.status} tone={TONE[token.status]} />
            </View>

            <Text style={[t.h3, { marginTop: 4 }]}>{token.title}</Text>
            <Text style={[t.small, { marginTop: 2 }]}>
              {token.kind} · {KIND_NOTE[token.kind]}
              {edited ? " · edited" : ""}
              {token.latencyMs !== null ? ` · ${(token.latencyMs / 1000).toFixed(1)} s` : ""}
            </Text>

            {token.error ? (
              <Text style={[t.small, { color: colors.accent, marginTop: 4 }]}>{token.error}</Text>
            ) : null}

            {canEditPrompts && token.prompt !== null ? (
              <>
                <Pressable
                  onPress={() => setOpenId(open ? null : token.id)}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={{ paddingVertical: space.sm }}
                >
                  <Text style={[t.small, { color: colors.accent, fontWeight: "600" }]}>
                    {open ? "Hide the prompt" : "Read and edit the prompt"}
                  </Text>
                </Pressable>
                {open ? (
                  <TextInput
                    value={draft}
                    onChangeText={(text) => setEdits((prev) => ({ ...prev, [token.id]: text }))}
                    multiline
                    editable={!busy}
                    style={st.prompt}
                  />
                ) : null}
              </>
            ) : null}

            {/* The output of a token that has finished. Shown under it rather
                than on a screen of its own: the plan is the story. */}
            {token.output ? (
              <Text style={[t.small, { marginTop: space.sm, color: colors.ink }]} numberOfLines={6}>
                {token.output}
              </Text>
            ) : null}
          </View>
        );
      })}

      {canEditPrompts ? (
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button
            label={changed.length ? `Approve prompts (${changed.length} edited)` : "Approve prompts"}
            loading={busy}
            onPress={() => onApprovePrompts(changed)}
          />
          <Text style={[t.small, { color: colors.dim }]}>
            Only the prompts you changed are sent. Nothing runs until you approve them.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/* Step 5 — SHELIAK's check. It reports; it never decides, and the component
   says so where the findings end rather than in a tooltip. */
export function Check({ check }: { check: NonNullable<PlanView["check"]> }) {
  const concerns = check.verdict === "CONCERNS";
  return (
    <View style={[st.check, concerns ? { borderColor: colors.warn } : null]}>
      <View style={st.checkHead}>
        <Text style={st.badge}>SHELIAK</Text>
        <Text style={[t.small, { color: concerns ? colors.warn : colors.ok, fontWeight: "600", flex: 1 }]}>
          {check.verdict === "PASS"
            ? "Checked it and found nothing to raise"
            : concerns
              ? "Found something to look at before approving"
              : check.status === "ACTIVE"
                ? "Checking the result"
                : "Has not checked this yet"}
        </Text>
      </View>

      {check.findings.map((finding, i) => (
        <View key={i} style={st.finding}>
          <Text style={{ color: colors.warn }}>•</Text>
          <Text style={[t.small, { flex: 1, color: colors.ink }]}>{finding}</Text>
        </View>
      ))}

      {check.error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{check.error}</Text>
      ) : null}

      <Text style={[t.mono, st.foot]}>
        Sheliak only reports. You decide.{check.model ? ` · ${check.model}` : ""}
      </Text>
    </View>
  );
}

const st = {
  head: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: space.sm,
  },
  goal: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 24,
    color: colors.ink,
    marginTop: space.sm,
    paddingBottom: space.md,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.ink,
  },
  token: { paddingVertical: space.md, borderBottomWidth: hairline, borderBottomColor: colors.line },
  tokenTop: { flexDirection: "row" as const, alignItems: "center" as const, gap: space.sm },
  engine: {
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1,
    color: colors.accent,
    textTransform: "uppercase" as const,
  },
  prompt: {
    borderWidth: hairline,
    borderColor: colors.ink,
    backgroundColor: colors.bg,
    padding: space.md,
    minHeight: 110,
    fontFamily: fonts.mono,
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink,
    textAlignVertical: "top" as const,
  },
  check: { borderWidth: 1.5, borderColor: colors.line, padding: space.md, marginTop: space.md },
  checkHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.sm,
    marginBottom: space.sm,
  },
  badge: {
    fontFamily: fonts.mono,
    fontSize: 10,
    fontWeight: "700" as const,
    backgroundColor: colors.wash,
    color: colors.ink,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  finding: { flexDirection: "row" as const, gap: space.sm, paddingVertical: 5 },
  foot: {
    marginTop: space.sm,
    paddingTop: space.sm,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
};
