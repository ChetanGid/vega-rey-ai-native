import { useRef, useState, type ComponentRef } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { Button, Field, Screen } from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { useAuth } from "../../src/lib/auth";
import { api, errorText } from "../../src/lib/api";
import { colors, fonts, space, type as t } from "../../src/theme";

/* First run, the step the board did not draw.
 *
 * `me.mustChangePassword` comes back from /me, and the web app blocks the whole
 * shell on it (AppShell.tsx -> <ChangePassword required />). An account is
 * created by an administrator with a password they chose, so until this is done
 * somebody else knows how to sign in as you. It is therefore not skippable, and
 * there is no back arrow when it is required.
 *
 * The same screen is the optional "change password" from More, where it can be
 * left. `required` is read from /me rather than passed as a param, so no link
 * can talk the app out of the gate.
 *
 * The two client-side rules below (6 characters, the two must match) duplicate
 * the server deliberately: the server answers "Use at least 6 characters." only
 * after a round trip, and it never sees the confirmation field at all. */
export default function Password() {
  const { me, refreshMe } = useAuth();
  const required = !!me?.mustChangePassword;

  const nextRef = useRef<ComponentRef<typeof TextInput>>(null);
  const againRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const filled = current.length > 0 && next.length > 0 && again.length > 0;

  function leave() {
    if (required) router.replace("/");
    else if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/more");
  }

  async function save() {
    if (!filled || busy) return;
    if (next.length < 6) return setError("Use at least 6 characters.");
    if (next !== again) return setError("The two new passwords are not the same.");
    if (next === current) return setError("That is the password you already have.");
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(current, next);
      /* The server clears mustChangePassword on success. Re-reading /me is what
         lets the gate in app/index.tsx stop sending you back here. */
      await refreshMe();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDone(true);
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e, "That did not work."));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen>
        <View style={{ flex: 1, padding: space.xl, justifyContent: "center", alignItems: "center" }}>
          <View style={st.seal}>
            <Icon name="tick" size={30} color={colors.accentInk} />
          </View>
          <Text style={[t.h1, { textAlign: "center", marginTop: space.lg }]}>Password changed</Text>
          <Text style={[t.small, { textAlign: "center", marginTop: space.sm }]}>
            {required
              ? "Only you know it now. Use it the next time you sign in."
              : "Use the new one the next time you sign in."}
          </Text>
          <View style={{ alignSelf: "stretch", marginTop: space.xxl }}>
            <Button label={required ? "Continue" : "Done"} onPress={leave} />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <KeyboardAwareScrollView
        contentContainerStyle={{ flexGrow: 1, padding: space.xl, paddingTop: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <View style={st.badge}>
          <Icon name="lock" size={26} color={colors.accent} />
        </View>

        <Text style={[t.h1, { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, marginTop: space.lg }]}>
          {required ? "Set your own password" : "Change password"}
        </Text>
        <Text style={[t.small, { marginTop: space.xs, marginBottom: space.xl }]}>
          {required
            ? "Your account was given a starting password by whoever created it. Choose your own before you carry on."
            : "You will need the one you use now."}
        </Text>

        <Field
          label={required ? "The password you were given" : "Current password"}
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="next"
          editable={!busy}
          onSubmitEditing={() => nextRef.current?.focus()}
        />

        <Field
          label="New password"
          ref={nextRef}
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          editable={!busy}
          onSubmitEditing={() => againRef.current?.focus()}
        />
        <Text style={[t.small, { marginTop: -space.md, marginBottom: space.lg }]}>At least 6 characters.</Text>

        <Field
          label="New password again"
          ref={againRef}
          value={again}
          onChangeText={setAgain}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          editable={!busy}
          onSubmitEditing={() => void save()}
        />

        {error ? (
          <Text style={[t.small, { color: colors.accent, marginBottom: space.md }]}>{error}</Text>
        ) : null}

        <Button label="Save password" loading={busy} disabled={!filled} onPress={() => void save()} />

        {required ? (
          <Text style={[t.small, { textAlign: "center", marginTop: space.lg }]}>
            This one cannot be skipped — until it is done, someone else knows how to sign in as you.
          </Text>
        ) : (
          <View style={{ marginTop: space.md }}>
            <Button variant="quiet" label="Cancel" onPress={leave} />
          </View>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const st = {
  badge: {
    width: 52,
    height: 52,
    borderWidth: 1.5,
    borderColor: colors.accent,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  seal: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.accent,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
};
