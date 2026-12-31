import { useRef, useState, type ComponentRef } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { Button, Field, LargeTitle, Screen } from "../../src/components/ui";
import { api, errorText } from "../../src/lib/api";
import { useAuth } from "../../src/lib/auth";
import { colors, space, type as t } from "../../src/theme";

/* The second half of a freelancer's sign-in.
 *
 * Their password alone never signs them in: the server answers it with an
 * mfaToken and waits for a code. That token is short-lived and is carried in
 * the route rather than stored — going back and starting again is the correct
 * way to recover from a stale one, and this way the back gesture does it.
 *
 * A backup code is accepted in the same box. The server takes either form
 * (accounts.routes.ts: `/^(\d{6}|[A-Za-z0-9]{4}-?[A-Za-z0-9]{4})$/`), and
 * someone reaching for a backup code has already lost their phone's
 * authenticator — a second screen to find would be the wrong moment for it. */
export default function Code() {
  const { mfaToken } = useLocalSearchParams<{ mfaToken: string }>();
  const { adoptFreelancer } = useAuth();
  const ref = useRef<ComponentRef<typeof TextInput>>(null);

  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clean = code.trim();
  const ready = /^\d{6}$/.test(clean) || /^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/.test(clean);

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { me } = await api.freelancerMfa(mfaToken, clean);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      adoptFreelancer(me);
      router.replace("/");
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e, "That code did not work. Try the next one it shows."));
      setCode("");
      ref.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ flexGrow: 1, paddingBottom: space.xl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title="Your code" kicker="ONE MORE STEP" />
        <Text style={[t.small, { paddingHorizontal: space.xl }]}>
          Open the authenticator app you set this account up with, and type what it shows for Vega Rey.
        </Text>

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Field
            label="The 6-digit code"
            ref={ref}
            value={code}
            onChangeText={setCode}
            keyboardType="default"
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            returnKeyType="go"
            editable={!busy}
            autoFocus
            placeholder="123456"
            maxLength={9}
            onSubmitEditing={() => void submit()}
            style={{ marginBottom: 0, fontFamily: "Fraunces_500Medium", fontSize: 21, letterSpacing: 4 }}
          />
          <Text style={[t.small, { marginTop: 6 }]}>
            It changes every 30 seconds. A backup code works here too.
          </Text>

          {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.lg }]}>{error}</Text> : null}

          <View style={{ marginTop: space.xl }}>
            <Button label="Sign in" loading={busy} disabled={!ready} onPress={() => void submit()} />
          </View>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
