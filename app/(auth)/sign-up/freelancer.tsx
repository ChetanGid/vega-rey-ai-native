import { useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, Stack } from "expo-router";
import * as Haptics from "expo-haptics";
import { Button, Field, LargeTitle, Screen } from "../../../src/components/ui";
import { Icon } from "../../../src/components/Icon";
import { api, errorText } from "../../../src/lib/api";
import { colors, space, type as t } from "../../../src/theme";

/* Step 1 of 3 — a freelancer's own account.
 *
 * Not the same endpoint as the other two doors, and not the same shape. A
 * mobile number is required here (the server refuses without one: codes go to
 * it), and signing up does not sign you in — it answers with an authenticator
 * to set up, which is step 2. The account exists either way, so leaving after
 * this screen is not a loss, it is an unfinished sign-up.
 *
 * The enrollment is carried forward in the route rather than held in a store:
 * one screen hands the next exactly what it needs, and a back gesture that
 * loses it is a back gesture that correctly lost it. */
export default function FreelancerSignUp() {
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const digits = phone.replace(/\D/g, "").length;
  const mismatch = confirm.length > 0 && confirm !== password;
  const ready =
    fullName.trim().length >= 2 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) &&
    digits >= 10 &&
    digits <= 15 &&
    password.length >= 6 &&
    confirm === password;

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const step = await api.freelancerSignup({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace({
        pathname: "/(auth)/sign-up/authenticator",
        params: { enrollToken: step.enrollToken, secret: step.secret, uri: step.otpauthUri },
      });
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e, "That did not work. Please check the form and try again."));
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
        <LargeTitle title="Create an account" kicker="STEP 1 OF 3" />
        <Text style={[t.small, { paddingHorizontal: space.xl, marginBottom: space.lg }]}>
          Your account first. Then your authenticator, then your profile.
        </Text>

        <View style={{ paddingHorizontal: space.xl }}>
          <Field
            label="Full name"
            value={fullName}
            onChangeText={setFullName}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            editable={!busy}
            placeholder="Meera Nair"
            onSubmitEditing={() => emailRef.current?.focus()}
          />

          <Field
            label="Email"
            ref={emailRef}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            editable={!busy}
            placeholder="meera@studio.in"
            onSubmitEditing={() => phoneRef.current?.focus()}
          />

          <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
            <Field
              label="Mobile"
              ref={phoneRef}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              returnKeyType="next"
              editable={!busy}
              placeholder="+91 98765 43210"
              onSubmitEditing={() => passwordRef.current?.focus()}
              style={{ marginBottom: 0 }}
            />
            <Text style={[t.small, { marginTop: 6 }]}>
              With the country code. Codes come here by SMS.
            </Text>
          </View>

          <View>
            <Field
              label="Password"
              ref={passwordRef}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!reveal}
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              editable={!busy}
              onSubmitEditing={() => confirmRef.current?.focus()}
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

          <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
            <Field
              label="Confirm it"
              ref={confirmRef}
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry={!reveal}
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              editable={!busy}
              onSubmitEditing={() => void submit()}
              style={{ marginBottom: 0 }}
            />
            <Text style={[t.small, { marginTop: 6, color: mismatch ? colors.accent : colors.muted }]}>
              {mismatch ? "The two do not match." : "At least six characters."}
            </Text>
          </View>

          {error ? <Text style={[t.small, { color: colors.accent }]}>{error}</Text> : null}

          <View style={{ marginTop: space.lg }}>
            <Button label="Create account" loading={busy} disabled={!ready} onPress={() => void submit()} />
            <Text style={[t.small, { marginTop: space.sm }]}>
              A leader reviews you before the ticket board opens. You can finish your profile meanwhile.
            </Text>
          </View>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
