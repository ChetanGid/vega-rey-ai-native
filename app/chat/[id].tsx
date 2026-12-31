import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Icon } from "../../src/components/Icon";
import { CardList } from "../../src/components/Cards";
import { Markdown } from "../../src/components/Markdown";
import { AnswerActions } from "../../src/components/AnswerActions";
import { Chip, Sheet, chipRow } from "../../src/components/Sheet";
import { MentionStrip, useMentions, withMention } from "../../src/components/Mentions";
import { Button, ErrorState, errorParts, Field, Loading, OfflineBar, QueuedBar, Screen, UndoBar } from "../../src/components/ui";
import { api, errorText, fmtTime, modelName, type Attachment, type Candidate, type Message } from "../../src/lib/api";
import { fileSize, MAX_FILES, pickDocument, pickPhoto, type Picked } from "../../src/lib/attach";
import { useChat, type Pending } from "../../src/lib/useChat";
import { useDictation } from "../../src/lib/dictate";
import { useOnline } from "../../src/lib/useOnline";
import { keys } from "../../src/lib/query";
import { colors, hairline, radius, space, type as t } from "../../src/theme";

/* Screen 4 — the chat thread.
 *
 * The one screen where the transport actually shows: the reply arrives as a
 * stream of deltas, so the answer grows in place under a status line that says
 * what the engines are doing. Stop ends it server-side as well as locally. */
export default function ChatThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const online = useOnline();

  // "Ask Vega" on Home routes here before a conversation exists; create it,
  // then swap the url so Back does not return to a dead screen.
  const create = useMutation({
    mutationFn: () => api.newConversation("VEGA_REY"),
    onSuccess: (res) => router.replace(`/chat/${res.conversation.id}`),
  });
  useEffect(() => {
    if (isNew && create.isIdle) create.mutate();
  }, [isNew, create]);

  const qc = useQueryClient();
  const chat = useChat(isNew ? null : id);
  const [text, setText] = useState("");
  /* Who the @ picked, kept beside the words rather than parsed back out of
     them: two colleagues can share a first name, and the server is given an
     id, not a spelling. Cleared when the text stops carrying the name. */
  const [mention, setMention] = useState<Candidate | null>(null);

  /* Only one model takes mentions — VEGA_REY — and the server says which in
     GET /models. Offering the list in front of a model that would ignore it
     is worse than not offering it at all. */
  const takesMentions = chat.choices.some((c) => c.choice === chat.choice && c.mentions);
  /* useChat has carried `choice` and `setChoice` since the composer was
     built, but nothing ever rendered the control, so a thread was stuck on
     whatever it opened with. One choice is not a choice — the row only earns
     its space when the server offers more than one. */
  const showModels = chat.choices.length > 1;
  const at = useMentions(text, takesMentions && online);

  /** Files going out with the next message. Cleared when it is sent. */
  const [files, setFiles] = useState<Picked[]>([]);
  const [picking, setPicking] = useState(false);

  /* Making a picture, which is its own endpoint rather than a message: the
     model that draws is not always the model this thread is talking to, and
     the server wants to be told which. Only the ones the server says are
     connected are offered. */
  const drawers = useMemo(
    () =>
      (["OPENAI", "CLAUDE"] as const).filter((p) =>
        chat.choices.some((c) => c.available && c.choice === p),
      ),
    [chat.choices],
  );
  const [drawing, setDrawing] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [drawer, setDrawer] = useState<"OPENAI" | "CLAUDE">("OPENAI");
  const [drawTrouble, setDrawTrouble] = useState<string | null>(null);
  const draw = useMutation({
    mutationFn: () => {
      // The chosen one if it is still connected, else the first that is. The
      // sheet cannot open with none, so there is always one to fall back to.
      const who = drawers.includes(drawer) ? drawer : drawers[0];
      if (!who) throw new Error("No model here draws pictures.");
      return api.makeImage(id, prompt.trim(), who);
    },
    onSuccess: () => {
      setDrawing(false);
      setPrompt("");
      setDrawTrouble(null);
      // The picture comes back as messages on the thread, so the thread is
      // what is re-read: no second place keeps a copy of it.
      void qc.invalidateQueries({ queryKey: keys.messages(id) });
    },
    onError: (e) => setDrawTrouble(errorText(e, "That picture could not be made.")),
  });
  const [attachError, setAttachError] = useState<string | null>(null);
  /* Dictation puts its result in the box rather than sending it: the board's
     rule is that you read what was heard before anyone else does. */
  const dictation = useDictation((heard) =>
    setText((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard)),
  );
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const stick = useRef(true);

  // Follow the newest line only while the reader is already at the bottom;
  // scrolling up to re-read keeps their place.
  useEffect(() => {
    if (stick.current) scroller.current?.scrollToEnd({ animated: true });
  }, [chat.messages, chat.pending]);

  if (isNew) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "New chat" }} />
        {create.isError ? (
          <ErrorState message={errorText(create.error)} {...errorParts(create.error)} onRetry={() => create.mutate()} />
        ) : (
          <Loading />
        )}
      </Screen>
    );
  }

  function submit() {
    const body = text.trim();
    if ((!body && !files.length) || chat.busy) return;
    stick.current = true;
    const going = files.map((f) => ({ name: f.name, data: f.data }));
    const to = mention && body.includes(`@${mention.fullName}`) ? mention.id : undefined;
    setText("");
    setFiles([]);
    setMention(null);
    setAttachError(null);
    void Haptics.selectionAsync();
    void chat.send(body, going.length ? going : undefined, to);
  }

  /** One picker at a time, and the refusal shown where the file would be. */
  async function add(from: "photo" | "file") {
    setPicking(false);
    if (files.length >= MAX_FILES) {
      setAttachError(`Attach at most ${MAX_FILES} files.`);
      return;
    }
    const got = from === "photo" ? await pickPhoto() : await pickDocument();
    if (got === null) return;
    if (typeof got === "string") {
      setAttachError(got);
      return;
    }
    setAttachError(null);
    setFiles((all) => [...all, got].slice(0, MAX_FILES));
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Vega",
          headerBackTitle: "Chats",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      {/* Offline: the thread above stays readable from cache, and anything
          typed since is held rather than lost. */}
      {!online ? <OfflineBar /> : null}
      <QueuedBar count={chat.queued.length} />

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={96}>
        {chat.loading ? (
          <Loading />
        ) : chat.loadError ? (
          <ErrorState message={chat.loadError} onRetry={chat.retry} />
        ) : (
          <ScrollView
            ref={scroller}
            contentContainerStyle={{ padding: space.lg, paddingBottom: space.xl }}
            keyboardDismissMode="interactive"
            onScroll={(e) => {
              const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
              stick.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 48;
            }}
            scrollEventThrottle={64}
          >
            {chat.messages.length === 0 && chat.pending.length === 0 ? (
              <Text style={[t.small, { textAlign: "center", marginTop: space.xxl }]}>
                Ask anything. Vega plans the work, runs it, and says what it did.
              </Text>
            ) : null}

            {chat.messages.map((m) => (
              <Bubble
                key={m.id}
                message={m}
                conversationId={id}
                busy={chat.busy}
                onMark={(patch) => chat.mark(m.id, patch)}
                onRetry={() => void chat.again(m.id)}
              />
            ))}

            {chat.pending.map((p) => (
              <PendingBubble key={p.requestId} pending={p} />
            ))}

            {/* Offline: what you typed is held, and shown held — readable,
                clearly not sent, in the place it will occupy once it goes. */}
            {chat.queued.map((body, i) => (
              <View key={`queued-${i}`} style={[s.bubbleWrap, { alignItems: "flex-end" }]}>
                <View style={[s.bubble, s.mine, { opacity: 0.5 }]}>
                  <Text style={[t.body, { color: colors.accentInk }]}>{body}</Text>
                </View>
                <Text style={[t.label, { marginTop: 4 }]}>Queued — sends when you are back online</Text>
              </View>
            ))}
          </ScrollView>
        )}

        {chat.error ? (
          <Text style={[t.small, { color: colors.accent, paddingHorizontal: space.lg, paddingBottom: space.sm }]}>
            {chat.error}
          </Text>
        ) : null}

        {dictation.error ? (
          <Pressable onPress={dictation.clearError} style={s.micError}>
            <Text style={[t.small, { color: colors.accent }]}>{dictation.error}</Text>
          </Pressable>
        ) : null}

        {attachError ? (
          <Pressable onPress={() => setAttachError(null)} style={s.micError}>
            <Text style={[t.small, { color: colors.accent }]}>{attachError}</Text>
          </Pressable>
        ) : null}

        {/* Going out with the next message. Tap one to take it off again. */}
        {files.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.tray}
            keyboardShouldPersistTaps="handled"
          >
            {files.map((f, i) => (
              <Pressable
                key={`${f.name}-${i}`}
                onPress={() => setFiles((all) => all.filter((_, n) => n !== i))}
                accessibilityRole="button"
                accessibilityLabel={`Take ${f.name} off`}
                style={s.chip}
              >
                <Icon name={f.image ? "image" : "file"} size={14} color={colors.accent} />
                <Text style={[t.small, { color: colors.ink, maxWidth: 140 }]} numberOfLines={1}>
                  {f.name}
                </Text>
                <Text style={t.label}>{fileSize(f.size)}</Text>
                <Icon name="cross" size={13} color={colors.muted} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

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

        {showModels ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={s.models}
            contentContainerStyle={s.modelsRow}
          >
            {chat.choices.map((c) => (
              <Chip
                key={c.choice}
                label={c.label.replace(" (test model)", "")}
                small
                on={c.choice === chat.choice}
                off={!c.available}
                onPress={() => chat.setChoice(c.choice)}
              />
            ))}
          </ScrollView>
        ) : null}

        <View style={[s.composer, showModels ? { borderTopWidth: 0 } : null]}>
          {/* Photos and files go up inside the message itself, as base64 in the
              JSON body — the chat endpoint has no multipart upload. */}
          <Pressable
            onPress={() => setPicking(true)}
            disabled={!online || chat.busy || dictation.state !== "idle"}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Attach a photo or a file"
            style={[s.mic, !online || chat.busy || dictation.state !== "idle" ? { opacity: 0.35 } : null]}
          >
            <Icon name="clip" size={20} color={colors.muted} />
          </Pressable>

          {/* The mic is in the composer, not on a screen of its own. While it
              is recording the text box is replaced by the recording state, so
              there is no way to type into a field you are also dictating. */}
          <Pressable
            onPress={() =>
              dictation.state === "recording" ? void dictation.stop() : void dictation.start()
            }
            disabled={!online || chat.busy || dictation.state === "working"}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={dictation.state === "recording" ? "Stop dictating" : "Dictate"}
            style={[s.mic, dictation.state === "recording" ? s.micOn : null]}
          >
            {dictation.state === "working" ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Icon
                name={dictation.state === "recording" ? "stop" : "mic"}
                size={20}
                color={dictation.state === "recording" ? colors.accentInk : colors.muted}
              />
            )}
          </Pressable>

          {dictation.state === "recording" ? (
            <Pressable onPress={() => void dictation.cancel()} style={s.listening}>
              <Text style={[t.small, { color: colors.accent }]}>Listening — tap to discard</Text>
            </Pressable>
          ) : (
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={
                dictation.state === "working" ? "Writing down what you said…" : online ? "Ask Vega…" : "Offline"
              }
              placeholderTextColor={colors.dim}
              editable={online && dictation.state === "idle"}
              multiline
              style={s.input}
              onFocus={() => {
                stick.current = true;
              }}
            />
          )}
          {chat.streaming ? (
            <Pressable
              onPress={() => void chat.stop()}
              style={s.send}
              accessibilityRole="button"
              accessibilityLabel="Stop"
            >
              <Icon name="stop" size={18} color={colors.accentInk} />
            </Pressable>
          ) : (
            <Pressable
              onPress={submit}
              disabled={!text.trim() || chat.busy || !online}
              style={[s.send, !text.trim() || chat.busy || !online ? { opacity: 0.35 } : null]}
              accessibilityRole="button"
              accessibilityLabel="Send"
            >
              {chat.busy ? (
                <ActivityIndicator color={colors.accentInk} size="small" />
              ) : (
                <Icon name="send" size={18} color={colors.accentInk} />
              )}
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>

      <Sheet visible={picking} onClose={() => setPicking(false)} title="Attach">
        <View style={{ gap: space.sm, paddingBottom: space.md }}>
          <Button label="A photo" icon="image" variant="secondary" onPress={() => void add("photo")} />
          <Button label="A file" icon="file" variant="secondary" onPress={() => void add("file")} />
          <Text style={[t.small, { textAlign: "center" }]}>
            Five at most, 25 MB each. A picture is kept whole; from anything else only the text is read.
          </Text>
          {/* Making one, rather than sending one. Offered here because this is
              where somebody already is when they are thinking about pictures,
              and only when a model that draws is connected. */}
          {drawers.length ? (
            <>
              <View style={{ height: space.sm }} />
              <Button
                label="Make a picture"
                icon="spark"
                variant="secondary"
                onPress={() => {
                  setPicking(false);
                  setDrawing(true);
                }}
              />
            </>
          ) : null}
        </View>
      </Sheet>

      <Sheet
        visible={drawing}
        onClose={draw.isPending ? () => undefined : () => setDrawing(false)}
        locked={draw.isPending}
        title="Make a picture"
        subtitle="Describe it. The picture comes back into this chat."
      >
        <Field
          label="WHAT TO DRAW"
          value={prompt}
          onChangeText={setPrompt}
          multiline
          maxLength={1000}
          autoFocus
          placeholder="A paper boat on a dark river, ink drawing"
          style={{ minHeight: 80 }}
        />
        {drawers.length > 1 ? (
          <>
            <Text style={t.label}>WHO DRAWS IT</Text>
            <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
              {drawers.map((d) => (
                <Chip key={d} small label={d === "OPENAI" ? "ChatGPT" : "Claude"} on={drawer === d} onPress={() => setDrawer(d)} />
              ))}
            </View>
          </>
        ) : null}
        {drawTrouble ? <Text style={[t.small, { color: colors.warn, marginBottom: space.md }]}>{drawTrouble}</Text> : null}
        <Button
          label="Make it"
          loading={draw.isPending}
          disabled={prompt.trim().length < 3}
          onPress={() => draw.mutate()}
        />
        <View style={{ height: space.sm }} />
        <Button variant="quiet" label="Not now" disabled={draw.isPending} onPress={() => setDrawing(false)} />
      </Sheet>

      {chat.lastSent ? (
        <UndoBar
          label={chat.lastSent.label}
          onUndo={() => chat.undo(chat.lastSent!.requestId)}
          onDone={chat.clearLastSent}
        />
      ) : null}
    </Screen>
  );
}

function Bubble({
  message,
  conversationId,
  busy,
  onMark,
  onRetry,
}: {
  message: Message;
  conversationId: string;
  busy: boolean;
  onMark: (patch: { feedback?: "UP" | "DOWN" | null; bookmarked?: boolean }) => void;
  onRetry: () => void;
}) {
  const mine = message.senderType === "USER";
  /* Two shapes for the same thing. The send response puts cards on the message
     as `cards`; the stored message keeps them under `card.cards`. Reading both
     is what makes a card survive a reload rather than vanish. */
  const cards = message.cards ?? message.card?.cards ?? [];
  const files = message.attachments ?? [];
  if (message.senderType === "SYSTEM") {
    return <Text style={[t.small, { textAlign: "center", marginVertical: space.md }]}>{message.body}</Text>;
  }
  return (
    <View style={[s.bubbleWrap, mine ? { alignItems: "flex-end" } : { alignItems: "flex-start" }]}>
      {!mine ? (
        <Text style={[t.label, { marginBottom: 4 }]}>
          {message.senderName ?? modelName(message.aiModel) ?? "Vega"}
        </Text>
      ) : null}

      {/* What went with the question, or came back with the answer. A picture
          is returned whole, with its bytes; anything else keeps only its name,
          because the server stores the text and throws the file away. */}
      {files.length ? (
        <View style={[s.files, mine ? { justifyContent: "flex-end" } : null]}>
          {files.map((f, i) => (
            <FileChip key={i} file={f} />
          ))}
        </View>
      ) : null}

      {message.body.trim() ? (
        <View style={[s.bubble, mine ? s.mine : s.theirs]}>
          {/* An answer is markdown; a question is what the person typed, and
              rendering their asterisks as italics would change their words. */}
          {message.senderType === "AI" ? (
            <Markdown text={message.body} />
          ) : (
            <Text style={[t.body, mine ? { color: colors.accentInk } : null]}>{message.body}</Text>
          )}
        </View>
      ) : null}

      <Text style={[t.label, { marginTop: 4 }]}>{fmtTime(message.createdAt)}</Text>

      {/* Only under an answer from a model. A colleague's reply is not
          something to rate, and a retry would re-ask the machine instead. */}
      {message.senderType === "AI" ? (
        <AnswerActions
          text={message.body}
          feedback={message.feedback ?? null}
          bookmarked={!!message.bookmarked}
          busy={busy}
          onSave={onMark}
          onRetry={onRetry}
        />
      ) : null}

      {cards.length ? (
        <View style={{ width: "100%", maxWidth: "96%" }}>
          <CardList conversationId={conversationId} messageId={message.id} cards={cards} />
        </View>
      ) : null}
    </View>
  );
}

/** A picture, drawn; anything else, named. */
function FileChip({ file }: { file: Attachment }) {
  if (file.kind === "image" && file.data) {
    return (
      <Image
        source={{ uri: `data:${file.mediaType ?? "image/png"};base64,${file.data}` }}
        style={s.picture}
        resizeMode="cover"
        accessibilityLabel={file.name}
      />
    );
  }
  return (
    <View style={s.chip}>
      <Icon name="file" size={14} color={colors.accent} />
      <Text style={[t.small, { color: colors.ink }]} numberOfLines={1}>
        {file.name}
      </Text>
      <Text style={t.label}>{fileSize(file.size)}</Text>
    </View>
  );
}

function PendingBubble({ pending }: { pending: Pending }) {
  return (
    <View style={[s.bubbleWrap, { alignItems: "flex-start" }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <ActivityIndicator size="small" color={colors.accent} />
        <Text style={[t.label, { color: colors.accent }]}>{pending.display}</Text>
      </View>
      {pending.text ? (
        <View style={[s.bubble, s.theirs]}>
          <Text style={t.body}>{pending.text}</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  bubbleWrap: { marginBottom: space.lg },
  bubble: { maxWidth: "88%", paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.card },
  mine: { backgroundColor: colors.accent },
  theirs: { backgroundColor: colors.surface, borderWidth: hairline, borderColor: colors.line },
  /* Sits directly on top of the composer and takes the hairline with it, so
   * the dock still reads as one surface rather than two stacked bars. */
  models: {
    /* flexShrink 0 is the point of this block. The dock holds the mention
     * strip, this row and the composer; with the keyboard up they compete
     * for what is left, and a row that may shrink loses — it kept its
     * width and lost its height, so the chips were sliced through the
     * middle of their labels. It gives up nothing now; the strip above it
     * scrolls instead. */
    flexGrow: 0,
    flexShrink: 0,
    paddingTop: space.sm,
    paddingBottom: space.xs,
    backgroundColor: colors.surface,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
  /* The padding belongs to the content, not to the frame. On the frame it
   * clips the first and last chip against the edge instead of letting them
   * scroll clear of it — which is why ChatGPT sat half off the screen. And
   * no flexWrap: a wrapping row inside a horizontal scroller folds the
   * chips onto a second line rather than extending past the edge. */
  modelsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.lg,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 42,
    backgroundColor: colors.bg,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
    paddingHorizontal: space.md,
    paddingTop: 10,
    paddingBottom: 10,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: colors.ink,
  },
  mic: {
    width: 42,
    height: 42,
    borderRadius: radius.button,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  micOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  micError: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  listening: {
    flex: 1,
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: space.md,
    backgroundColor: colors.wash,
    borderRadius: radius.button,
  },
  files: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6, maxWidth: "88%" },
  picture: { width: 160, height: 160, borderRadius: radius.card, borderWidth: hairline, borderColor: colors.line },
  tray: { gap: 6, paddingHorizontal: space.lg, paddingBottom: space.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: space.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  send: {
    width: 42,
    height: 42,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
});
