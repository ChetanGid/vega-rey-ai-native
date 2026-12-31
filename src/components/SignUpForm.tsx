import { useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Button, Field, LargeTitle, Screen } from "./ui";
import { Chip, chipRow } from "./Sheet";
import { Icon } from "./Icon";
import { api, errorText, type AccountKind } from "../lib/api";
import { useAuth } from "../lib/auth";
import { keys } from "../lib/query";
import { colors, space, type as t } from "../theme";

/* The two forms behind "Create an account".
 *
 * One endpoint, one shape: /auth/signup takes kind plus four fields, and an
 * organization adds its name and the field it works in. So this is one
 * component with two routes in front of it rather than two screens that drift.
 *
 * The checks here are the server's own, in the same words — accounts.routes.ts
 * for the shapes, accounts.service.ts for "pick the field, or type your own".
 * Sending a form to be refused is a round trip that teaches nothing.
 *
 * The field chips wrap onto as many rows as they need. The artboard scrolls
 * them sideways because a 844px frame cannot grow; a phone's form scrolls, so
 * wrapping is simply the better of the two here. */

const KIND: Record<AccountKind, { kicker: string; done: string }> = {
  PERSONAL: {
    kicker: "JUST ME",
    done: "You are signed in straight away. No colleagues, no tasks — chats and projects of your own.",
  },
  ORGANIZATION: {
    kicker: "MY COMPANY",
    done: "You become the first person in it, and the one who runs it.",
  },
};

/** The server's own rule: an email it will take. Kept loose on purpose — the
 *  server is the judge, this only stops the obviously-unfinished. */
const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export function SignUpForm({ kind }: { kind: AccountKind }) {
  const { signUp } = useAuth();
  const org = kind === "ORGANIZATION";

  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const orgRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [field, setField] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [ownField, setOwnField] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Both forms read this, not only the organization one: `signupOpen` is the
     server's switch, and a form that cannot be sent should say so before it is
     filled in rather than after. */
  const options = useQuery({
    queryKey: keys.accountOptions,
    queryFn: () => api.accountOptions(),
    staleTime: 60 * 60_000,
  });
  const closed = options.data?.signupOpen === false;

  const fieldChosen = ownField ? custom.trim().length > 0 : field !== null;
  const ready =
    !closed &&
    fullName.trim().length >= 2 &&
    looksLikeEmail(email) &&
    password.length >= 6 &&
    (!org || (orgName.trim().length > 0 && fieldChosen));

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signUp({
        kind,
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        ...(phone.trim() && { phone: phone.trim() }),
        ...(org && {
          organizationName: orgName.trim(),
          ...(ownField ? { customField: custom.trim() } : { field: field ?? undefined }),
        }),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      /* The two questions about the account, asked once, while the person is
         still in the mood to answer them. It ends by replacing itself with the
         gate, which decides whether this new session is offered Face ID — so
         the Face ID step is not skipped, only deferred by two taps. An account
         with nothing to ask redirects on through by itself. */
      router.replace("/welcome");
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
        <LargeTitle title="Create an account" kicker={KIND[kind].kicker} />

        {closed ? (
          <View style={{ marginHorizontal: space.xl, marginBottom: space.lg, padding: space.md, backgroundColor: colors.warnWash }}>
            <Text style={[t.small, { color: colors.warn }]}>
              Creating an account is not open yet. Ask whoever invited you for a login instead.
            </Text>
          </View>
        ) : null}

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

          <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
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
              style={{ marginBottom: 0 }}
            />
            <Text style={[t.small, { marginTop: 6 }]}>You sign in with it.</Text>
          </View>

          <Field
            label="Mobile number (optional)"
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
          />

          <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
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
                returnKeyType={org ? "next" : "go"}
                editable={!busy}
                onSubmitEditing={() => (org ? orgRef.current?.focus() : void submit())}
                style={{ marginBottom: 0 }}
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
            <Text style={[t.small, { marginTop: 6 }]}>At least six characters.</Text>
          </View>

          {org ? (
            <>
              <Field
                label="Organization name"
                ref={orgRef}
                value={orgName}
                onChangeText={setOrgName}
                autoCapitalize="words"
                autoComplete="organization"
                textContentType="organizationName"
                returnKeyType="done"
                editable={!busy}
                placeholder="Diwine Code"
              />

              <Text style={t.label}>Which field does it work in?</Text>
              <View style={[chipRow, { marginTop: space.sm }]}>
                {(options.data?.fields ?? []).map((f) => (
                  <Chip
                    key={f.key}
                    small
                    label={f.label}
                    on={!ownField && field === f.key}
                    onPress={() => {
                      setOwnField(false);
                      setField(f.key);
                    }}
                  />
                ))}
                <Chip
                  small
                  label="Something else"
                  on={ownField}
                  onPress={() => {
                    setOwnField(true);
                    setField(null);
                  }}
                />
              </View>

              {ownField ? (
                <View style={{ marginTop: space.md }}>
                  <Field
                    label="Your field"
                    value={custom}
                    onChangeText={setCustom}
                    autoCapitalize="sentences"
                    returnKeyType="go"
                    editable={!busy}
                    placeholder="Logistics"
                    onSubmitEditing={() => void submit()}
                    style={{ marginBottom: 0 }}
                  />
                </View>
              ) : null}

              <Text style={[t.small, { marginTop: space.sm }]}>
                Answers follow it. You can change it later in your account.
              </Text>
            </>
          ) : null}

          {error ? (
            <Text style={[t.small, { color: colors.accent, marginTop: space.lg }]}>{error}</Text>
          ) : null}

          <View style={{ marginTop: space.xl }}>
            <Button label="Create account" loading={busy} disabled={!ready} onPress={() => void submit()} />
            <Text style={[t.small, { marginTop: space.sm }]}>{KIND[kind].done}</Text>
          </View>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
