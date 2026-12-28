import { useCallback, useEffect, useState } from "react";
import { Modal, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "./ui";
import { Icon } from "./Icon";
import { askNotifications, declineNotifications, shouldExplainNotifications } from "../lib/notify";
import { colors, hairline, radius, space, type as t } from "../theme";

/* The explainer that precedes the system dialog.
 *
 * It names the three things Vega Rey will send and says "nothing else",
 * because an ask that does not say what it is for is the reason people
 * decline. Mounted once in the tab layout and silent until the conditions in
 * notify.ts are met, so it can never appear on launch. */
export function NotificationPrompt() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(() => {
      void shouldExplainNotifications().then((yes) => {
        if (!cancelled && yes) setOpen(true);
      });
    }, 1200);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, []);

  const allow = useCallback(() => {
    setOpen(false);
    void askNotifications();
  }, []);

  const later = useCallback(() => {
    setOpen(false);
    declineNotifications();
  }, []);

  /* Same reason as Sheet: a Modal is outside the navigator, so the system
   * navigation bar would sit over "Not now". space.xxl alone is 32dp and a
   * three-button bar is about 48. */
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={later}>
      <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" }}>
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.card * 6,
            borderTopRightRadius: radius.card * 6,
            borderTopWidth: hairline,
            borderTopColor: colors.line,
            padding: space.xl,
            paddingBottom: space.xxl + insets.bottom,
            gap: space.md,
          }}
        >
          <Icon name="clock" size={26} color={colors.accent} />
          <Text style={t.h2}>Get told when a reply lands</Text>
          <Text style={t.small}>
            Requests can take a few minutes. We will notify you when one finishes, when a task is
            assigned to you and when a proposal needs your approval — nothing else.
          </Text>
          <View style={{ gap: space.sm, marginTop: space.sm }}>
            <Button label="Allow notifications" onPress={allow} />
            <Button label="Not now" variant="quiet" onPress={later} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
