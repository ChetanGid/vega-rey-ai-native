import { Stack } from "expo-router";
import { colors, fonts } from "../../src/theme";

/* The sign-in stack draws its own chrome: no header on the screens you land
 * on, but the sign-up screens turn one on for its back chevron, the same way
 * every pushed screen in the app does. The palette has to be repeated here —
 * these options live on this Stack, not the root one, so a header turned on
 * inside it would otherwise come back in react-navigation's own white. */
export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontFamily: fonts.display, color: colors.ink },
        headerTintColor: colors.accent,
        headerShadowVisible: false,
      }}
    />
  );
}
