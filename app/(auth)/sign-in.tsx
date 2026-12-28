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
import { colors, fonts, space, type as t } from "../../src/theme";

/* Screen 1 — Sign in. Drawn from the "Paper · the app" board.
 *
 * Vega Rey does not self-serve: an administrator issues the login. So there is
 * no "create account", no "forgot password" that goes anywhere, and the copy
 * says so rather than leaving a dead link.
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
      await signIn(loginId.trim(), password);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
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

        <View style={{ marginTop: "auto", paddingTop: space.xxl, alignItems: "center" }}>
          <Text style={[t.small, { textAlign: "center" }]}>
            Trouble signing in? Ask your workspace owner.
          </Text>
          <Text style={[t.label, { marginTop: space.sm }]}>Vega Rey</Text>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
