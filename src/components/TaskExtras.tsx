import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useMutation } from "@tanstack/react-query";
import { Button, Empty, Field, Section } from "./ui";
import { Icon } from "./Icon";
import {
  api,
  errorText,
  fetchTaskFile,
  fmtTime,
  uploadTaskFile,
  type TaskDetail,
  type TaskFile,
} from "../lib/api";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* The three things a task can carry that the lifecycle board never drew, all
 * of them real endpoints that went unused until now:
 *
 *   POST   /tasks/:id/files           raw bytes, name in a header
 *   GET    /tasks/:id/files/:fileId   the bytes back
 *   DELETE /tasks/:id/files/:fileId
 *   POST   /tasks/:id/rating          1..5, once the work is COMPLETED
 *   POST   /tasks/:id/summary         what this task amounts to
 *   POST   /tasks/:id/ask             a question about it
 *
 * Each returns the whole task (except summary and ask, which return text), so
 * they hand it straight back to the screen's cache rather than refetching. */

const sizeOf = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;

/* ------------------------------------------------------------------ *
 * Files
 * ------------------------------------------------------------------ */

export function TaskFiles({
  taskId,
  files,
  onTask,
}: {
  taskId: string;
  files: TaskFile[];
  onTask: (r: { task: TaskDetail }) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: async () => {
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (picked.canceled || !picked.assets?.[0]) return null;
      const a = picked.assets[0];
      /* One path for both platforms: fetching the picked uri gives a Blob on
         web (a blob: url) and on a device (a file: url). Where a device
         refuses that, the file-system reader is the fallback — it is the only
         way to get at the bytes without a base64 round trip. */
      let body: Blob | ArrayBuffer;
      try {
        body = await (await fetch(a.uri)).blob();
      } catch {
        body = await new FileSystem.File(a.uri).arrayBuffer();
      }
      return uploadTaskFile(taskId, { name: a.name, mime: a.mimeType || "application/octet-stream", body });
    },
    onSuccess: (r) => {
      if (r) onTask(r);
    },
  });

  const drop = useMutation({
    mutationFn: (fileId: string) => api.removeTaskFile(taskId, fileId),
    onSuccess: onTask,
  });

  /* Opening one. On the web the browser already knows what to do with a blob
     url; on a phone the bytes have to land on disk before anything can show
     them, which is what the share sheet needs anyway. */
  const open = async (f: TaskFile) => {
    setBusy(f.id);
    try {
      const blob = await fetchTaskFile(taskId, f.id);
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(blob);
        window.open(url, "_blank");
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      } else {
        const out = new FileSystem.File(FileSystem.Paths.cache, f.name);
        if (out.exists) out.delete();
        out.create();
        out.write(new Uint8Array(await blob.arrayBuffer()));
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(out.uri, { mimeType: f.mime });
      }
    } catch {
      /* The row stays; the error is not worth a modal over a preview. */
    } finally {
      setBusy(null);
    }
  };

  const err = add.isError ? errorText(add.error) : drop.isError ? errorText(drop.error) : null;

  return (
    <Section label={files.length ? `Files · ${files.length}` : "Files"}>
      {files.length === 0 ? (
        <Empty title="Nothing attached" body="Drawings, exports, a screenshot of the thing that broke." />
      ) : (
        files.map((f, i) => (
          <View key={f.id} style={[st.row, i === 0 ? null : st.rule]}>
            <Icon name="file" size={20} color={colors.muted} />
            <Pressable style={{ flex: 1 }} onPress={() => void open(f)} accessibilityRole="button">
              <Text style={t.body} numberOfLines={1}>
                {f.name}
              </Text>
              <Text style={t.small}>
                {sizeOf(f.size)} · {fmtTime(f.createdAt)}
              </Text>
            </Pressable>
            {busy === f.id ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Pressable
                onPress={() => drop.mutate(f.id)}
                disabled={drop.isPending}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${f.name}`}
              >
                <Icon name="cross" size={18} color={colors.muted} />
              </Pressable>
            )}
          </View>
        ))
      )}

      <View style={st.pad}>
        <Button label="Attach a file" icon="plus" variant="secondary" loading={add.isPending} onPress={() => add.mutate()} />
        {err ? <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{err}</Text> : null}
      </View>
    </Section>
  );
}

/* ------------------------------------------------------------------ *
 * Rating
 * ------------------------------------------------------------------ */

export function TaskRating({
  taskId,
  rating,
  onTask,
}: {
  taskId: string;
  rating: NonNullable<TaskDetail["rating"]>;
  onTask: (r: { task: TaskDetail }) => void;
}) {
  const rate = useMutation({ mutationFn: (stars: number) => api.rateTask(taskId, stars), onSuccess: onTask });
  const shown = rate.variables ?? rating.mine ?? 0;

  return (
    <Section label="How it went">
      <View style={st.pad}>
        {rating.canRate ? (
          <>
            <Text style={[t.small, { marginBottom: space.sm }]}>
              {rating.mine
                ? "You rated this. Tapping again changes it."
                : "Only the people who gave the work out can rate it, and only once it is done."}
            </Text>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable
                  key={n}
                  onPress={() => rate.mutate(n)}
                  disabled={rate.isPending}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`${n} of 5`}
                  accessibilityState={{ selected: n <= shown }}
                >
                  <Icon name="star" size={28} color={n <= shown ? colors.accent : colors.line} />
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {rating.count > 0 ? (
          <Text style={[t.small, rating.canRate ? { marginTop: space.sm } : null]}>
            {rating.average} out of 5, from {rating.count} {rating.count === 1 ? "person" : "people"}.
          </Text>
        ) : !rating.canRate ? (
          <Text style={t.small}>Not rated.</Text>
        ) : null}

        {rate.isError ? (
          <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{errorText(rate.error)}</Text>
        ) : null}
      </View>
    </Section>
  );
}

/* ------------------------------------------------------------------ *
 * Summary and questions
 * ------------------------------------------------------------------ */

export function TaskAsk({ taskId }: { taskId: string }) {
  const [question, setQuestion] = useState("");
  /* Kept here, not in the cache: it is a conversation about the task, not a
     fact about it, and it is gone when you leave — which is honest, because
     the server keeps no history of it either. */
  const [turns, setTurns] = useState<{ role: "user" | "assistant"; content: string }[]>([]);

  const summarise = useMutation({
    mutationFn: () => api.taskSummary(taskId),
    onSuccess: (r) => setTurns((xs) => [...xs, { role: "assistant", content: r.summary }]),
  });

  const ask = useMutation({
    mutationFn: (q: string) => api.taskAsk(taskId, q, turns),
    onSuccess: (r, q) =>
      setTurns((xs) => [...xs, { role: "user", content: q }, { role: "assistant", content: r.answer }]),
  });

  const err = summarise.isError ? errorText(summarise.error) : ask.isError ? errorText(ask.error) : null;

  return (
    <Section label="Ask about this task">
      {turns.map((turn, i) => (
        <View key={i} style={[st.turn, i === 0 ? null : st.rule]}>
          <Text style={t.label}>{turn.role === "user" ? "You" : "Vega Rey"}</Text>
          <Text style={[t.body, { marginTop: 4 }]}>{turn.content}</Text>
        </View>
      ))}

      <View style={[st.pad, { gap: space.sm }]}>
        <Field
          label="Your question"
          value={question}
          onChangeText={setQuestion}
          placeholder="What is holding this up?"
          multiline
          style={{ minHeight: 56, textAlignVertical: "top" }}
        />
        <Button
          label="Ask"
          icon="spark"
          disabled={!question.trim()}
          loading={ask.isPending}
          onPress={() =>
            ask.mutate(question.trim(), {
              onSuccess: () => setQuestion(""),
            })
          }
        />
        <Button
          label={turns.length ? "Summarise it again" : "Summarise it"}
          variant="quiet"
          loading={summarise.isPending}
          onPress={() => summarise.mutate()}
        />
        {err ? <Text style={[t.small, { color: colors.accent }]}>{err}</Text> : null}
      </View>
    </Section>
  );
}

const st = {
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  turn: { paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface },
  rule: { borderTopWidth: hairline, borderTopColor: colors.line },
  pad: { paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface },
  name: { fontFamily: fonts.body },
} as const;
