import { useRef, useState, type ComponentRef } from "react";
import { Linking, StyleSheet, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Button, Field, LargeTitle, Screen } from "../../../src/components/ui";
import { api, errorText, type FreelancerMe } from "../../../src/lib/api";
import { useAuth } from "../../../src/lib/auth";
import { useFlash } from "../../../src/lib/flash";
import { colors, hairline, radius, space, type as t } from "../../../src/theme";

/* Step 2 of 3 — the authenticator.
 *
 * A freelancer account cannot be used without one: the server made the secret
 * when the account was made and will not start a session until a code from it
 * comes back. So this is not a screen to skip, and there is no "later".
 *
 * Two ways to hand the secret over, because one of them fails often enough to
 * matter: the otpauth:// link, which the authenticator app takes whole, and
 * the secret itself to type in, for the phone with no authenticator installed
 * yet or one that will not open a link. No QR code — the phone cannot scan its
 * own screen, so a QR here would be a picture of a dead end.
 *
 * Turning it on signs you in, and the token comes back as a cookie rather than
 * in the body (see api.freelancerEnroll). Hence the last step reads the
 * account back from /freelancer/me rather than claiming a session it has no
 * token for: if the cookie did not take, this screen says so plainly instead
 * of sending someone into an app that will 401. */
export default function Authenticator() {
  const { enrollToken, secret, uri } = useLocalSearchParams<{
    enrollToken: string;
    secret: string;
    uri: string;
  }>();
  const say = useFlash();
  const { adoptFreelancer } = useAuth();
  const codeRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ me: FreelancerMe | null; cookie: boolean } | null>(null);

  const ready = /^\d{6}$/.test(code);

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { me } = await api.freelancerEnroll(enrollToken, code);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      /* Turning the authenticator on is also the moment the server starts the
         session, so this is a sign-in as well as a last step. Read it back
         first: that call answers from the cookie and nothing else, which makes
         it the one honest test of whether the cookie took. */
      const live = await api.freelancerMe().then((r) => r.me).catch(() => null);
      adoptFreelancer(live ?? me);
      setDone({ me: live ?? me, cookie: live !== null });
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e, "That code did not work. Try the next one it shows."));
      setCode("");
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const waiting = done.me?.status === "PENDING";
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={{ flex: 1, padding: space.xl, paddingTop: space.xxl }}>
          <Text style={t.label}>STEP 2 OF 3 · DONE</Text>
          <Text style={[t.h1, { marginTop: space.sm }]}>Your account is ready</Text>
          <Text style={[t.small, { marginTop: space.sm }]}>
            {waiting
              ? "A leader reviews every new freelancer before the ticket board opens. You will be told when yours is through."
              : "Your authenticator is on. You will need it every time you sign in."}
          </Text>

          <View style={{ marginTop: space.xl, gap: space.sm }}>
            <Text style={t.label}>WHAT IS SET UP</Text>
            <Line label="Account" value={done.me?.email ?? "made"} />
            <Line label="Authenticator" value="on" />
            <Line label="Board" value={done.me?.boardOpen ? "open to you" : "waiting on a leader"} />
          </View>

          {done.cookie ? null : (
            <Text style={[t.small, { marginTop: space.lg, color: colors.warn }]}>
              This device would not keep the sign-in. You can still sign in with your password and a code.
            </Text>
          )}

          <View style={{ marginTop: "auto" }}>
            <Button label="Go to your account" onPress={() => router.replace("/")} />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ flexGrow: 1, paddingBottom: space.xl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title="Set up your authenticator" kicker="STEP 2 OF 3" />
        <Text style={[t.small, { paddingHorizontal: space.xl }]}>
          Your account is made. It cannot be used until an authenticator app holds its code — every sign-in asks for
          one.
        </Text>

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Button
            label="Open your authenticator app"
            variant="secondary"
            onPress={() => {
              void Linking.openURL(uri).catch(() =>
                setError("No authenticator app answered. Type the secret below into one instead."),
              );
            }}
          />

          <Text style={[t.label, { marginTop: space.xl }]}>OR TYPE THIS SECRET IN</Text>
          <View style={s.secret}>
            <Text style={[t.mono, { flex: 1, color: colors.ink }]} selectable>
              {secret}
            </Text>
            <Button
              iconOnly
              icon="copy"
              variant="quiet"
              label="Copy the secret"
              onPress={() => {
                void Clipboard.setStringAsync(secret);
                say("Secret copied");
              }}
            />
          </View>
          <Text style={[t.small, { marginTop: 6 }]}>
            Add it as a time-based account. Your email is the name it should go under.
          </Text>

          <View style={{ marginTop: space.xl }}>
            <Field
              label="The 6-digit code it shows"
              ref={codeRef}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              returnKeyType="go"
              editable={!busy}
              placeholder="123456"
              maxLength={6}
              onSubmitEditing={() => void submit()}
              style={{ marginBottom: 0, fontFamily: "Fraunces_500Medium", fontSize: 21, letterSpacing: 4 }}
            />
            <Text style={[t.small, { marginTop: 6 }]}>
              The code changes every 30 seconds. If one is refused, wait for the next.
            </Text>
          </View>

          {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.lg }]}>{error}</Text> : null}

          <View style={{ marginTop: space.xl }}>
            <Button label="Turn it on" loading={busy} disabled={!ready} onPress={() => void submit()} />
          </View>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.line}>
      <Text style={[t.small, { flex: 1 }]}>{label}</Text>
      <Text style={[t.small, { color: colors.ink }]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  secret: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginTop: 6,
    paddingLeft: space.md,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: space.sm,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
});
