import { useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { Button, Field, Screen } from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { Mark } from "../../src/components/Mark";
import { useAuth } from "../../src/lib/auth";
import { errorText } from "../../src/lib/api";
import { colors, fonts, hairline, space, type as t } from "../../src/theme";

/* Screen 1 — Sign in. Drawn from the "Paper · the app" board.
 *
 * It used to say an administrator issues every login, and offered no way to
 * make one, because that was true. It is not any more: /auth/signup takes a
 * normal user or an organization and signs them straight in, so the door is
 * here. "Forgotten your password?" goes to /(auth)/forgot, which covers both
 * kinds of account — they have separate stores and separate reset routes, so
 * that screen asks which rather than guessing.
 *
 * One form, three kinds of account. A freelancer types the same two things
 * here — the server recognises the account and answers with the next step of
 * their sign-in rather than a session, which is why submit() can end on
 * another screen instead of in the app.
 *
 * The board also puts "or / Use Face ID" under the button. It is not here, and
 * deliberately: Face ID cannot sign you in, because there is nothing on the
 * device to unlock until you have signed in once with a password. It unlocks a
 * session you already have, which is the lock screen in app/index.tsx. */
export default function SignIn() {
  const { signIn } = useAuth();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = loginId.trim().length > 0 && password.length > 0;

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const step = await signIn(loginId.trim(), password);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      /* A freelancer's password is only the first half. The server says which
         half is left: a code from an authenticator they already have, or the
         enrolment they never finished. */
      if (step?.step === "mfa") {
        router.push({ pathname: "/(auth)/code", params: { mfaToken: step.mfaToken } });
        return;
      }
      if (step?.step === "enroll") {
        router.push({
          pathname: "/(auth)/sign-up/authenticator",
          params: { enrollToken: step.enrollToken, secret: step.secret, uri: step.otpauthUri },
        });
        return;
      }
      /* Back to the gate, not straight to the tabs: it is the one place that
         knows whether this account still has someone else's password and
         whether this device has been offered Face ID. */
      router.replace("/");
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e, "That login did not work."));
      setPassword("");
      passwordRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView
        contentContainerStyle={{ flexGrow: 1, padding: space.xl, paddingTop: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <Mark size={34} />
        <Text
          style={[
            t.h1,
            { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, marginTop: space.lg },
          ]}
        >
          Vega Rey
        </Text>
        <Text style={[t.small, { marginTop: space.xs, marginBottom: space.xxl }]}>
          Sign in to your workspace
        </Text>

        <Field
          label="Login ID"
          value={loginId}
          onChangeText={setLoginId}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          returnKeyType="next"
          editable={!busy}
          onSubmitEditing={() => passwordRef.current?.focus()}
          placeholder="ravi.menon"
        />

        <View>
          <Field
            label="Password"
            ref={passwordRef}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!reveal}
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            editable={!busy}
            onSubmitEditing={() => void submit()}
          />
          <Pressable
            onPress={() => setReveal((r) => !r)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={reveal ? "Hide password" : "Show password"}
            style={{ position: "absolute", right: space.md, top: 30 }}
          >
            <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={colors.dim} />
          </Pressable>
        </View>

        {error ? (
          <View style={{ marginBottom: space.md }}>
            <Text style={[t.small, { color: colors.accent }]}>{error}</Text>
          </View>
        ) : null}

        <Button label="Sign in" loading={busy} disabled={!ready} onPress={() => void submit()} />

        <View style={{ marginTop: "auto", paddingTop: space.xxl }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <View style={{ flex: 1, height: hairline, backgroundColor: colors.line }} />
            <Text style={t.label}>New here</Text>
            <View style={{ flex: 1, height: hairline, backgroundColor: colors.line }} />
          </View>
          <View style={{ marginTop: space.lg }}>
            <Button
              variant="secondary"
              label="Create an account"
              onPress={() => router.push("/(auth)/sign-up")}
            />
          </View>
          <View style={{ marginTop: space.sm }}>
            <Button variant="quiet" label="Forgotten your password?" onPress={() => router.push("/(auth)/forgot")} />
          </View>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
