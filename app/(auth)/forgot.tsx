import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { Button, Field, LargeTitle, Row, Screen, Section } from "../../src/components/ui";
import { api, errorText } from "../../src/lib/api";
import { colors, radius, space, type as t } from "../../src/theme";

/* A forgotten password, both kinds of account.
 *
 * Sign-in is one door — the server works out from the login whether it is
 * staff or a freelancer. This cannot be: the two have separate stores and
 * separate reset routes, and asking the wrong one sends a code to nobody and
 * says nothing useful. So the screen asks, once, rather than guessing.
 *
 * Two steps on one screen rather than two: the code arrives within seconds
 * and is typed straight in, and a second screen would lose the address it
 * went to, which is the one thing worth seeing while waiting for it.
 */

type Kind = "staff" | "freelancer";

export default function Forgot() {
  const [kind, setKind] = useState<Kind>("staff");
  const [login, setLogin] = useState("");
  const [channel, setChannel] = useState<"EMAIL" | "SMS">("EMAIL");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<{ otpId: string; sentTo: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const ask = useMutation({
    mutationFn: () =>
      kind === "staff"
        ? api.forgotPassword(login.trim(), channel)
        : api.freelancerForgot(login.trim(), channel),
    onSuccess: (r) => {
      setSent({ otpId: r.otpId, sentTo: r.sentTo });
      setError(null);
    },
    onError: (e) => setError(errorText(e, "That code could not be sent.")),
  });

  const reset = useMutation({
    mutationFn: () =>
      kind === "staff"
        ? api.resetPassword(sent!.otpId, code.trim(), password)
        : api.freelancerReset(sent!.otpId, code.trim(), password),
    onSuccess: () => {
      setDone(true);
      setError(null);
    },
    onError: (e) => setError(errorText(e, "That code did not work.")),
  });

  if (done) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
        <LargeTitle title="Password changed" kicker="ALL DONE" />
        <Text style={[t.body, { paddingHorizontal: space.xl, marginBottom: space.xl }]}>
          Every other device is signed out. Sign in again with the new password.
        </Text>
        <View style={{ paddingHorizontal: space.xl }}>
          <Button label="Sign in" onPress={() => router.replace("/(auth)/sign-in")} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title="Forgotten password" kicker="SIGNING IN" />

        {!sent ? (
          <>
            <Section label="WHICH ACCOUNT">
              <Row
                first
                title="Our team"
                meta="You work here"
                right={<Dot on={kind === "staff"} />}
                onPress={() => setKind("staff")}
              />
              <Row
                title="A freelancer"
                meta="You bid for work here"
                right={<Dot on={kind === "freelancer"} />}
                onPress={() => setKind("freelancer")}
              />
            </Section>

            <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg }}>
              <Field
                label="EMAIL OR MOBILE"
                value={login}
                onChangeText={setLogin}
                placeholder="What you sign in with"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
              />
            </View>

            <Section label="SEND THE CODE">
              <Row first title="By email" right={<Dot on={channel === "EMAIL"} />} onPress={() => setChannel("EMAIL")} />
              <Row title="By text message" meta="Needs a mobile on the account" right={<Dot on={channel === "SMS"} />} onPress={() => setChannel("SMS")} />
            </Section>

            {error ? <Trouble>{error}</Trouble> : null}

            <View style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
              <Button
                label="Send me a code"
                loading={ask.isPending}
                disabled={login.trim().length < 3}
                onPress={() => ask.mutate()}
              />
            </View>
          </>
        ) : (
          <>
            <Text style={[t.body, { paddingHorizontal: space.xl, marginBottom: space.lg }]}>
              {sent.sentTo ? `Sent to ${sent.sentTo}.` : "Sent."} It runs out shortly, so use it now.
            </Text>
            <View style={{ paddingHorizontal: space.xl }}>
              <Field
                label="THE CODE"
                value={code}
                onChangeText={setCode}
                placeholder="6 digits"
                keyboardType="number-pad"
                autoFocus
              />
              <Field
                label="YOUR NEW PASSWORD"
                value={password}
                onChangeText={setPassword}
                placeholder="At least six characters"
                secureTextEntry
                autoCapitalize="none"
              />
            </View>

            {error ? <Trouble>{error}</Trouble> : null}

            <View style={{ paddingHorizontal: space.xl, marginTop: space.lg, gap: space.sm }}>
              <Button
                label="Change the password"
                loading={reset.isPending}
                disabled={code.trim().length < 4 || password.length < 6}
                onPress={() => reset.mutate()}
              />
              {/* Starting over rather than resending: a second code for the
                  same request would make the first one dead and the two
                  indistinguishable in the inbox. */}
              <Button variant="quiet" label="Use a different account" onPress={() => (setSent(null), setCode(""), setPassword(""), setError(null))} />
            </View>
          </>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

function Dot({ on }: { on: boolean }) {
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: radius.pill,
        borderWidth: 1.5,
        borderColor: on ? colors.accent : colors.line,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {on ? <View style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.accent }} /> : null}
    </View>
  );
}

function Trouble({ children }: { children: string }) {
  return (
    <View
      style={{
        marginHorizontal: space.xl,
        marginTop: space.lg,
        padding: space.sm,
        backgroundColor: colors.warnWash,
        borderRadius: radius.button,
      }}
    >
      <Text style={[t.small, { color: colors.warn }]}>{children}</Text>
    </View>
  );
}
