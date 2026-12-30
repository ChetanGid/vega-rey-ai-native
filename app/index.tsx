import { Redirect } from "expo-router";
import { Text, View } from "react-native";
import { useAuth } from "../src/lib/auth";
import { Button, Loading, Screen } from "../src/components/ui";
import { Mark } from "../src/components/Mark";
import { fonts, space, type as t } from "../src/theme";

/** The gate. Nothing renders until the keychain has been read. */
export default function Index() {
  const { me, freelancer, status, unlock, signOut, biometricAsked } = useAuth();

  if (status === "loading") {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  /* The lock screen. This — not sign in — is where Face ID belongs: there is a
   * session in the keychain and the only question is whether it is you. It
   * wears the sign-in board's treatment so the two read as one place. */
  if (status === "locked") {
    return (
      <Screen>
        <View style={{ flex: 1, padding: space.xl, paddingTop: space.xxl }}>
          <Mark size={34} />
          <Text
            style={[
              t.h1,
              { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, marginTop: space.lg },
            ]}
          >
            Locked
          </Text>
          <Text style={[t.small, { marginTop: space.xs }]}>
            Unlock with Face ID or your device passcode to pick up where you left off.
          </Text>

          <View style={{ marginTop: space.xxl }}>
            <Button icon="faceId" label="Use Face ID" onPress={() => void unlock()} />
            <View style={{ height: space.md }} />
            <Button variant="quiet" label="Sign in with a password" onPress={() => void signOut()} />
          </View>

          <View style={{ marginTop: "auto", alignItems: "center" }}>
            <Text style={t.label}>Vega Rey</Text>
          </View>
        </View>
      </Screen>
    );
  }

  if (status !== "signedIn") return <Redirect href="/(auth)/sign-in" />;

  /* A freelancer, before any of the staff checks below: none of them apply.
     They have no `mustChangePassword` — their password is their own from the
     first minute — and the Face ID offer locks a keychain token they do not
     have. Their side of the app is its own stack. */
  if (freelancer) return <Redirect href="/freelancer/account" />;

  /* First run, in the order the board walks it.
   *
   * 1. The password, when the server says it is someone else's choice. This is
   *    ahead of everything, including Face ID: locking a session you do not
   *    yet own is the wrong order.
   * 2. The Face ID offer, once, on a device that has a sensor.
   * Both are redirects rather than modals, so the back gesture cannot skip
   * them and nothing behind them is on screen to tap. */
  if (me?.mustChangePassword) return <Redirect href="/(auth)/password" />;
  if (!biometricAsked) return <Redirect href="/(auth)/face-id" />;

  return <Redirect href="/(tabs)" />;
}
