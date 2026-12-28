import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "./Icon";
import { useNotifications } from "../lib/notifications";
import { colors, space, type as t } from "../theme";

/* The bell, for a screen header.
 *
 * The count is the server's `unreadCount`, not the length of the list: the
 * list is capped at 50 rows and the count is not, so counting the rows would
 * quietly stop at 50.
 *
 * Capped at 99+ because the glyph is 24px and a four-digit badge is a smear. */
export function Bell() {
  const unread = useNotifications().data?.unreadCount ?? 0;

  return (
    <Pressable
      onPress={() => router.push("/notifications")}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      style={({ pressed }) => [{ paddingBottom: space.xs }, pressed ? { opacity: 0.6 } : null]}
    >
      <Icon name="bell" size={24} color={colors.ink} />
      {unread > 0 ? (
        <View style={badge}>
          <Text style={[t.label, { color: colors.accentInk, fontSize: 9, letterSpacing: 0 }]}>
            {unread > 99 ? "99+" : unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const badge = {
  position: "absolute" as const,
  top: -4,
  right: -8,
  minWidth: 17,
  height: 17,
  borderRadius: 9,
  paddingHorizontal: 4,
  backgroundColor: colors.accent,
  alignItems: "center" as const,
  justifyContent: "center" as const,
};
