import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";

import { AuthProvider, useAuth } from "../src/lib/auth";
import { useLiveEvents } from "../src/lib/events";
import { FlashProvider } from "../src/lib/flash";
import { useNotificationTaps } from "../src/lib/notify";
import { persistOptions, queryClient } from "../src/lib/query";
import { ThemeProvider, colors, fonts, isDark } from "../src/theme";

void SplashScreen.preventAutoHideAsync();

/**
 * The gate, for every screen rather than one.
 *
 * app/index.tsx decides where a signed-in person belongs — locked, change
 * your password, the Face ID offer, or the tabs. The hole was that it only
 * decides while it is *mounted*: once you are on /more or /proposals, index
 * is not on screen, so signing out cleared the session and left you looking
 * at the screen you were already on. The next tap would 401; nothing moved.
 *
 * This watches the session from the root, where it is always mounted, and
 * sends you back to index when it stops being good. Index then does the
 * deciding, so there is still exactly one place that knows the rules.
 *
 * It also catches the case nobody taps: a token that expires mid-session.
 * The 401 handler in auth.tsx sets the same status, so an expired session
 * now lands on sign-in instead of on a screen full of failing queries.
 */
function AuthGate() {
  const { status } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    // Still reading the keychain — nobody is anywhere yet.
    if (status === "loading") return;
    /* The generated route types say there is always at least one segment,
       so this is read as the wider thing it is at runtime: at "/" there is
       no first segment at all. */
    const first = segments[0] as string | undefined;
    // index itself is the gate; bouncing it to itself would loop.
    if (!first) return;
    // The sign-in, password and Face ID screens are where a signed-out
    // person is supposed to be.
    if (first === "(auth)") return;

    /* Straight to sign-in, not to "/".
     *
     * "/" is ambiguous here: app/index.tsx and app/(tabs)/index.tsx both
     * claim it, because a group adds no path segment. Replacing with "/"
     * from inside the tabs resolved to the tabs' own Home — so signing out
     * left you on a signed-out Home with an empty name, which is the bug
     * this gate was added to fix, one screen further along.
     *
     * "locked" is deliberately not handled here. It is only ever set while
     * index is already the screen, and index owns the lock treatment; a
     * redirect would be aiming at a route that does not exist. */
    if (status === "signedOut") router.replace("/(auth)/sign-in");
  }, [status, segments, router]);

  return null;
}

/** Holds the /events stream open. Renders nothing; it is here for its effect. */
function Live() {
  useLiveEvents();
  return null;
}

/* Sends a tapped notification to the thing it is about.
 *
 * At the root because a cold-start tap has to be caught before any screen
 * has mounted — the notification that launched the app is already in hand by
 * the time a screen could ask. Renders nothing. */
function NotificationTaps() {
  useNotificationTaps();
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_500Medium,
    Fraunces_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
          <AuthProvider>
            <ThemeProvider>
              {/* Outside the Stack and above it: a sheet that closes still
                  gets to say so, and the bar survives the screen it was
                  raised on. */}
              <FlashProvider>
              {/* One SSE connection for the whole app, inside AuthProvider
                  because it only runs once there is a session to stream. */}
              <AuthGate />
              <Live />
              <NotificationTaps />
              {/* Dark glyphs on paper, light glyphs on ink. */}
              <StatusBar style={isDark ? "light" : "dark"} />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.bg },
                  animation: "slide_from_right",
                  /* The nav bar is react-navigation's, not this app's, so it
                     kept its own default white while everything under it went
                     dark. Three screens had already set these by hand; set
                     once here, every screen that shows a header follows the
                     palette and those three become redundant rather than
                     load-bearing. */
                  headerStyle: { backgroundColor: colors.bg },
                  headerTitleStyle: { fontFamily: fonts.display, color: colors.ink },
                  headerTintColor: colors.accent,
                  headerShadowVisible: false,
                }}
              >
                <Stack.Screen name="index" />
                <Stack.Screen name="(auth)" />
                <Stack.Screen name="(tabs)" />
              </Stack>
              </FlashProvider>
            </ThemeProvider>
          </AuthProvider>
        </PersistQueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
