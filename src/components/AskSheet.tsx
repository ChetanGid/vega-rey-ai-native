import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Button, Loading } from "./ui";
import { Chip, chipRow, Sheet, sheetInput } from "./Sheet";
import { MentionStrip, useMentions, withMention } from "./Mentions";
import { api, errorText, modelName, type Candidate, type ModelChoice } from "../lib/api";
import { estimateTokens, useAsk, type Sent } from "../lib/ask";
import { keys } from "../lib/query";
import { colors, space, type as t } from "../theme";

/* Workflow 1, step 2 — "Write and pick".
 *
 * "Send to" is built from GET /models rather than hard-coded. The board drew
 * four flat chips — Sonnet 5.5, Haiku 5.5, Opus 5.5, A person — but the API
 * has two levels: four choices (Vega Rey Assistant, Claude, ChatGPT, Central
 * Agent), of which Claude and ChatGPT carry a list of model ids and the other
 * two carry none. Flattening that would mean inventing the mapping, so the
 * sheet shows the choices and, under them, the picked choice's models when it
 * has any. Unavailable choices are drawn but not pressable, because which
 * providers are connected is a fact about the deployment worth seeing. */
export function AskSheet({
  visible,
  onClose,
  onSent,
  initialText = "",
}: {
  visible: boolean;
  onClose: () => void;
  onSent: (sent: Sent) => void;
  initialText?: string;
}) {
  /* Held here rather than in Body because the scrim belongs to the Sheet: a
     tap outside while a send is in flight would hide a request that is still
     going, and its success would then navigate from a sheet nobody can see.
     Set from mutate's callbacks, which are event handlers, not effects. */
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible={visible} onClose={onClose} title="New request" locked={busy}>
      <Body onSent={onSent} onClose={onClose} initialText={initialText} onBusy={setBusy} />
    </Sheet>
  );
}

function Body({
  onSent,
  onClose,
  initialText,
  onBusy,
}: {
  onSent: (sent: Sent) => void;
  onClose: () => void;
  initialText: string;
  onBusy: (busy: boolean) => void;
}) {
  const [text, setText] = useState(initialText);
  /** Null until somebody taps a chip; before that the server's default stands. */
  const [pick, setPick] = useState<{ choice: ModelChoice; modelId: string | null } | null>(null);

  const models = useQuery({ queryKey: keys.models, queryFn: () => api.models() });
  const ask = useAsk();

  const fallback = models.data
    ? (models.data.choices.find((c) => c.choice === models.data!.default && c.available) ??
      models.data.choices.find((c) => c.available))
    : undefined;
  const choice = pick?.choice ?? fallback?.choice ?? null;
  const modelId = pick ? pick.modelId : (fallback?.defaultModel ?? fallback?.models[0]?.id ?? null);
  const current = models.data?.choices.find((c) => c.choice === choice);

  /* The sheet has told people to "type @" since workflow 1 and offered no
     list to pick from. Same picker as the chat composer. */
  const [mention, setMention] = useState<Candidate | null>(null);
  const at = useMentions(text, !!current?.mentions);

  const tokens = useMemo(() => estimateTokens(text), [text]);
  const ready = text.trim().length > 0 && !!choice && !ask.isPending;

  const send = () => {
    if (!ready || !choice) return;
    onBusy(true);
    ask.mutate(
      {
        body: text,
        modelChoice: choice,
        ...(current?.models.length && modelId ? { modelId } : {}),
        // Only if the name is still in the words; deleting it unpicks them.
        ...(mention && text.includes(`@${mention.fullName}`) ? { mentionEmployeId: mention.id } : {}),
      },
      {
        /* A draft has no VR- reference and nothing to show in the request
           log, so it goes where it actually exists: the chat the task was
           written in. The caller's onSent only ever sees a question. */
        onSuccess: (r) => {
          if (!r.draft) {
            onSent(r);
            return;
          }
          // Close first: navigating out from under an open sheet leaves the
          // scrim over the chat it just opened.
          onClose();
          router.push({ pathname: "/chat/[id]", params: { id: r.conversationId } });
        },
        onSettled: () => onBusy(false),
      },
    );
  };

  return (
    <>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="What do you need?"
        placeholderTextColor={colors.dim}
        multiline
        autoFocus
        editable={!ask.isPending}
        style={s.input}
      />

      {at.open ? (
        <MentionStrip
          query={at.query}
          people={at.people}
          searchedBy={at.searchedBy}
          loading={at.loading}
          onPick={(p) => {
            setMention(p);
            setText((v) => withMention(v, p.fullName));
          }}
        />
      ) : null}

      <Text style={[t.label, { marginTop: space.lg, marginBottom: space.sm }]}>Send to</Text>
      {models.isPending ? (
        <Loading />
      ) : models.isError ? (
        <Text style={[t.small, { color: colors.accent }]}>{errorText(models.error)}</Text>
      ) : (
        <>
          <View style={s.chips}>
            {models.data!.choices.map((c) => (
              <Chip
                key={c.choice}
                label={c.label.replace(" (test model)", "")}
                on={c.choice === choice}
                off={!c.available}
                onPress={() => setPick({ choice: c.choice, modelId: c.defaultModel ?? c.models[0]?.id ?? null })}
              />
            ))}
          </View>

          {current?.models.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space.sm }}>
              <View style={s.chips}>
                {current.models.map((m) => (
                  <Chip
                    key={m.id}
                    label={modelName(m.id) || m.label}
                    small
                    on={m.id === modelId}
                    onPress={() => setPick({ choice: current.choice, modelId: m.id })}
                  />
                ))}
              </View>
            </ScrollView>
          ) : null}

          {current?.mentions ? (
            <Text style={[t.small, { marginTop: space.sm }]}>
              {mention
                ? `It goes to ${mention.fullName} as a task, not to a model.`
                : "Type @ in the question to send it to a person instead. A title works too — @Head."}
            </Text>
          ) : null}
        </>
      )}

      <Text style={[t.small, { marginTop: space.lg }]}>
        {tokens ? `About ${tokens.toLocaleString()} tokens. ` : ""}What it cost is shown on the request once the answer
        lands.
      </Text>

      {ask.isError ? (
        <Text style={[t.small, { marginTop: space.sm, color: colors.accent }]}>{errorText(ask.error)}</Text>
      ) : null}

      <View style={{ marginTop: space.lg }}>
        <Button label="Send" icon="send" onPress={send} loading={ask.isPending} disabled={!ready} />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  input: { ...sheetInput, minHeight: 72 },
  chips: chipRow,
});
