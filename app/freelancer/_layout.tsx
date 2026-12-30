import { Redirect, Stack } from "expo-router";
import { useAuth } from "../../src/lib/auth";
import { colors, fonts } from "../../src/theme";

/* The freelancer's side of the app: a Stack holding the tabs.
 *
 * The tabs alone are not enough. A bottom-tab navigator has no stack of its
 * own, so a screen that lives under one cannot be pushed over it — reaching
 * it swaps what a tab shows, with no back and no way out. The profile's four
 * screens and a ticket are all pushed from inside a tab, so they belong one
 * level up, over the bar rather than inside it. The root does exactly this
 * with (tabs) and the staff detail screens beside it.
 *
 * The sign-in checks sit here, above both, so neither the tabs nor anything
 * pushed over them renders for an account that has no business in here. */
export default function FreelancerLayout() {
  const { status, freelancer } = useAuth();

  /* Come down while rendering, not in an effect, so the navigator is never
     rebuilt around a null account. */
  if (status === "signedOut") return <Redirect href="/(auth)/sign-in" />;
  if (status === "signedIn" && !freelancer) return <Redirect href="/" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        // The pushed screens turn their own header on; set the palette once
        // here so none of them arrives in react-navigation's white.
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontFamily: fonts.display, color: colors.ink },
        headerTintColor: colors.accent,
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}
