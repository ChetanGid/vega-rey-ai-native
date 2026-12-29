import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, hairline, radius, space, type as t } from "../theme";

/* The bottom sheet the boards use for anything you write rather than read:
 * a new request, a new task. Not a screen — no header, no back button, and
 * dismissing it loses nothing.
 *
 * `children` is mounted only while the sheet is open, which is what lets each
 * sheet's fields start from their props with no effect resetting them. That is
 * a behaviour, not a detail: the alternative is one long-lived component reset
 * by a useEffect, which is the same thing with a cascading render in it.
 *
 * Two sheets had a copy of this each — scrim, lift, sheet, grabber, title and
 * a Chip — until the second one made the duplication obvious. */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  /** While a write is in flight, tapping away would orphan it. */
  locked,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  locked?: boolean;
}) {
  /* A Modal is its own window: it is not inside the navigator, so nothing
   * has subtracted the navigation bar for it. Without this the last control
   * in a sheet — usually Cancel — sits under the system buttons. */
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      {visible ? (
        <>
          <Pressable
            style={s.scrim}
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={locked ? undefined : onClose}
          />
          {/* paddingTop keeps a full-height sheet clear of the status bar;
              without it a tall form ran under the clock. */}
          <KeyboardAvoidingView
            behavior="padding"
            style={[s.lift, { paddingTop: insets.top + space.md }]}
            keyboardVerticalOffset={0}
          >
            <View style={[s.sheet, { paddingBottom: space.xl + insets.bottom }]}>
              <View style={s.grabber} />
              <Text style={t.h2}>{title}</Text>
              {subtitle ? <Text style={[t.small, { marginTop: 2 }]}>{subtitle}</Text> : null}
              {/* Scrolls, and shrinks before it overflows.
                  The sheet is anchored to the bottom, so when the keyboard lifted
                  a tall form the top of it went off the screen — including the
                  field being typed into, with no way to scroll back to it.
                  flexShrink lets the body give way instead of the sheet growing
                  past the window. */}
              <ScrollView
                style={{ marginTop: space.lg, flexShrink: 1 }}
                contentContainerStyle={{ paddingBottom: space.xs }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {children}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </>
      ) : null}
    </Modal>
  );
}

/** A choice in a row of choices: model, due date, project. */
export function Chip({
  label,
  on,
  off,
  small,
  onPress,
}: {
  label: string;
  on: boolean;
  /** Drawn, but not pressable — an unavailable option is worth seeing. */
  off?: boolean;
  small?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled: off }}
      disabled={off}
      onPress={onPress}
      style={[s.chip, small ? s.chipSmall : null, on ? s.chipOn : null, off ? { opacity: 0.4 } : null]}
    >
      <Text
        style={[
          small ? t.small : t.body,
          { fontFamily: "Inter_600SemiBold" },
          on ? { color: colors.accentInk } : { color: colors.muted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** The row chips sit in. Exported so the sheets do not each define it. */
export const chipRow = { flexDirection: "row", flexWrap: "wrap", gap: space.sm } as const;

/** The one multiline field a sheet is built around. */
export const sheetInput = {
  fontFamily: "Fraunces_500Medium",
  fontSize: 17,
  lineHeight: 24,
  color: colors.ink,
  paddingBottom: space.md,
  borderBottomWidth: 1.5,
  borderBottomColor: colors.line,
  textAlignVertical: "top",
} as const;

const s = StyleSheet.create({
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim },
  lift: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    /* Never taller than the space the keyboard leaves. */
    maxHeight: "100%",
    backgroundColor: colors.surface,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
    borderTopLeftRadius: radius.button,
    borderTopRightRadius: radius.button,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xl,
  },
  grabber: { width: 38, height: 3, backgroundColor: colors.dim, alignSelf: "center", marginBottom: space.lg },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  chipSmall: { paddingHorizontal: 11, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
