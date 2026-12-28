import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Speech from "expo-speech";
import * as Localization from "expo-localization";
import * as Haptics from "expo-haptics";
import { Icon, type IconName } from "./Icon";
import { colors, hairline, radius } from "../theme";

/* Workflow 18, step 2 — the six things you can do with an answer.
 *
 * Copy, read aloud, good, bad, ask again, keep. The same six the website puts
 * under an answer, in the same order, because somebody who has used both
 * should not have to look twice.
 *
 * Two of the six are local and two are not:
 *   copy and read aloud touch nothing on the server;
 *   good / bad / keep are PATCH …/feedback — one endpoint, two fields;
 *   ask again is POST …/retry, which deletes the old answer server-side.
 *
 * The up and down arrows are a pair, so tapping the one that is already on
 * clears it rather than setting it twice — `feedback: null` is what the server
 * takes for "no opinion". */
export function AnswerActions({
  text,
  feedback,
  bookmarked,
  busy,
  onSave,
  onRetry,
}: {
  text: string;
  feedback: "UP" | "DOWN" | null;
  bookmarked: boolean;
  busy: boolean;
  onSave: (patch: { feedback?: "UP" | "DOWN" | null; bookmarked?: boolean }) => void;
  onRetry: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  /* Leaving the thread stops the voice. Without this the phone carries on
     reading an answer from a screen that is no longer open. */
  useEffect(() => () => void Speech.stop(), []);

  const copy = () => {
    void Clipboard.setStringAsync(text).then(() => {
      void Haptics.selectionAsync();
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const speak = () => {
    if (speaking) {
      void Speech.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    Speech.speak(text, {
      language: Localization.getLocales()[0]?.languageTag ?? "en-US",
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  return (
    <View style={s.bar} accessibilityRole="toolbar" accessibilityLabel="What to do with this answer">
      <Act name={copied ? "tick" : "copy"} label={copied ? "Copied" : "Copy"} onPress={copy} on={copied} />
      <Act
        name={speaking ? "stop" : "sound"}
        label={speaking ? "Stop reading" : "Read aloud"}
        onPress={speak}
        on={speaking}
      />
      <Act
        name="thumbUp"
        label="Good answer"
        on={feedback === "UP"}
        onPress={() => onSave({ feedback: feedback === "UP" ? null : "UP" })}
      />
      <Act
        name="thumbDown"
        label="Not a good answer"
        on={feedback === "DOWN"}
        onPress={() => onSave({ feedback: feedback === "DOWN" ? null : "DOWN" })}
      />
      <Act name="retry" label="Ask the same question again" onPress={onRetry} disabled={busy} />
      <Act name="star" label="Keep this answer" on={bookmarked} onPress={() => onSave({ bookmarked: !bookmarked })} />
    </View>
  );
}

function Act({
  name,
  label,
  onPress,
  on,
  disabled,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  on?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      style={[s.act, on ? s.on : null, disabled ? { opacity: 0.35 } : null]}
    >
      <Icon name={name} size={16} color={on ? colors.accent : colors.muted} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 6 },
  act: {
    width: 30,
    height: 28,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: hairline,
    borderColor: "transparent",
  },
  on: { backgroundColor: colors.wash, borderColor: colors.line },
});
